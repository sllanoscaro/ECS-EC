"""SMTP protocol boundaries distinguish explicit rejection, lost DATA confirmation and accepted QUIT failure."""

import ssl
import threading
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from ecs_ec.notifications.settings import NotificationSettings
from ecs_ec.notifications.transports import SMTPTransport


class Relay:
    """Internal deterministic SMTP peer double; never exposed as an HTTP failure control."""

    def __init__(self, *, final=(250, b"ok"), data=(354, b"go"), quit_fails=False):
        """Specify only protocol outcomes without credentials or personal message logging."""
        self.final, self.data_reply, self.quit_fails = final, data, quit_fails
        self.socket = SimpleNamespace(settimeout=lambda _: None)
        self.sock = self.socket
        self.receivers = []
        self.closed = False

    def connect(self, *args):
        """Return an explicit synthetic220 greeting."""
        return 220, b"ready"

    def ehlo(self):
        """Accept the greeting without advertising an external service."""
        return 250, b"hello"

    def mail(self, address):
        """Confirm the synthetic authorized sender."""
        return 250, b"ok"

    def rcpt(self, address):
        """Retain the sole envelope address for an assertion within this private test."""
        self.receivers.append(address)
        return 250, b"ok"

    def docmd(self, command):
        """Return the configured DATA pre-transfer reply."""
        assert command == "DATA"
        return self.data_reply

    def send(self, data):
        """Hold synthetic MIME bytes only in this test instance."""
        self.body = data

    def getreply(self):
        """Return or lose the configured final DATA acknowledgement."""
        if isinstance(self.final, Exception):
            raise self.final
        return self.final

    def quit(self):
        """Simulate clean shutdown or loss after DATA acceptance."""
        if self.quit_fails:
            raise OSError("synthetic disconnection")

    def close(self):
        """Expose deterministic resource closure for assertions."""
        self.closed = True


@pytest.mark.parametrize(
    ("final", "expected"),
    [
        ((250, b"ok"), "aceptada"),
        ((451, b"later"), "no_aceptada_transitoria"),
        ((550, b"rejected"), "no_aceptada_definitiva"),
        (TimeoutError(), "indeterminada"),
        (ssl.SSLError(), "indeterminada"),
    ],
)
def test_final_data_reply_controls_outcome(final, expected):
    """Only an actual positive final DATA response confirms acceptance."""
    relay = Relay(final=final)
    result = SMTPTransport(
        NotificationSettings(_env_file=None), smtp_factory=lambda **_: relay
    ).send(
        "person@example.test",
        "<one@example.test>",
        dict(subject="Resumen", text="Prueba", html="<p>Prueba</p>"),
    )
    assert result.outcome == expected and relay.closed
    assert relay.receivers == ["person@example.test"]
    assert b"Cc:" not in relay.body and b"Bcc:" not in relay.body


def test_quit_failure_preserves_confirmed_acceptance():
    """QUIT is cleanup; its failure never changes a positive DATA outcome into a retry."""
    relay = Relay(quit_fails=True)
    result = SMTPTransport(
        NotificationSettings(_env_file=None), smtp_factory=lambda **_: relay
    ).send(
        "person@example.test",
        "<one@example.test>",
        dict(subject="Resumen", text="Prueba", html="<p>Prueba</p>"),
    )
    assert result.outcome == "aceptada"


def test_data_command_rejection_is_confirmed_nonacceptance():
    """A450 before transfer can retry safely and never transmits the message body."""
    relay = Relay(data=(450, b"busy"))
    result = SMTPTransport(
        NotificationSettings(_env_file=None), smtp_factory=lambda **_: relay
    ).send(
        "person@example.test",
        "<one@example.test>",
        dict(subject="Resumen", text="Prueba", html="<p>Prueba</p>"),
    )
    assert result.outcome == "no_aceptada_transitoria" and not hasattr(relay, "body")


def test_production_tls_verifies_certificate_and_hostname_before_authentication():
    """Authenticated submission receives a default verified SSLContext; no plaintext fallback is attempted."""

    class ProductionRelay(Relay):
        """Private protocol observer checks the TLS/auth ordering without contacting any relay."""

        def starttls(self, *, context):
            """Assert standard certificate verification and hostname checks are enabled."""
            assert context.verify_mode == ssl.CERT_REQUIRED and context.check_hostname
            self.secure = True

        def login(self, username, password):
            """Credentials are supplied only after a successful TLS boundary."""
            assert (
                self.secure
                and username == "synthetic"
                and password == "synthetic-test-only"
            )

    options = NotificationSettings(
        _env_file=None,
        notification_enabled=True,
        mail_transport="smtp_produccion",
        smtp_host="smtp.example.com",
        smtp_port=587,
        smtp_starttls=True,
        smtp_username="synthetic",
        smtp_password="synthetic-test-only",
        mail_from="ecs@example.com",
        app_public_base_url="https://example.com",
    )
    relay = ProductionRelay()
    result = SMTPTransport(options, smtp_factory=lambda **_: relay).send(
        "recipient@example.com",
        "<one@example.com>",
        dict(subject="Resumen", text="Prueba", html="<p>Prueba</p>"),
    )
    assert result.outcome == "aceptada"


@pytest.fixture
def tls_relay(tmp_path):
    """Run one real STARTTLS conversation on loopback with a disposable certificate for `localhost`."""
    import socket

    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, "localhost")])
    now = datetime.now(UTC)
    certificate = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=5))
        .not_valid_after(now + timedelta(hours=1))
        .add_extension(
            x509.SubjectAlternativeName([x509.DNSName("localhost")]), critical=False
        )
        .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
        .sign(key, hashes.SHA256())
    )
    authority = tmp_path / "relay.pem"
    authority.write_bytes(certificate.public_bytes(serialization.Encoding.PEM))
    private = tmp_path / "relay.key"
    private.write_bytes(
        key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        )
    )
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(authority, private)
    listener = socket.create_server(("127.0.0.1", 0))
    listener.settimeout(10)
    commands = []

    def serve():
        """Record command verbs only; close as soon as the client leaves or rejects the certificate."""
        try:
            peer, _ = listener.accept()
            peer.settimeout(10)
            peer.sendall(b"220 ready\r\n")
            secure = False
            stream = peer.makefile("rb")
            while line := stream.readline():
                verb = line.split()[0].upper().decode()
                commands.append((verb, secure))
                if verb == "EHLO":
                    offer = b"AUTH PLAIN" if secure else b"STARTTLS"
                    peer.sendall(b"250-localhost\r\n250 " + offer + b"\r\n")
                elif verb == "STARTTLS":
                    peer.sendall(b"220 go\r\n")
                    peer = context.wrap_socket(peer, server_side=True)
                    stream, secure = peer.makefile("rb"), True
                elif verb == "AUTH":
                    peer.sendall(b"235 ok\r\n")
                elif verb == "DATA":
                    peer.sendall(b"354 go\r\n")
                    while stream.readline() not in (b".\r\n", b""):
                        pass
                    peer.sendall(b"250 queued\r\n")
                elif verb == "QUIT":
                    peer.sendall(b"221 bye\r\n")
                    break
                else:
                    peer.sendall(b"250 ok\r\n")
            peer.close()
        except OSError:
            pass

    worker = threading.Thread(target=serve, daemon=True)
    worker.start()
    yield SimpleNamespace(
        port=listener.getsockname()[1], authority=authority, commands=commands
    )
    worker.join(10)
    listener.close()


@pytest.mark.parametrize(
    ("host", "expected"),
    [("localhost", "aceptada"), ("127.0.0.1", "no_aceptada_definitiva")],
)
def test_real_starttls_checks_relay_name(tls_relay, monkeypatch, host, expected):
    """The actual smtplib client authenticates only inside TLS issued for the configured relay name."""
    real = ssl.create_default_context
    monkeypatch.setattr(
        "ecs_ec.notifications.transports.ssl.create_default_context",
        lambda: real(cafile=str(tls_relay.authority)),
    )
    options = SimpleNamespace(
        mail_transport="smtp_produccion",
        mail_from="ecs@example.com",
        smtp_host=host,
        smtp_port=tls_relay.port,
        smtp_username="synthetic",
        smtp_password=SimpleNamespace(get_secret_value=lambda: "synthetic-test-only"),
        smtp_attempt_timeout=10,
        smtp_socket_timeout=5,
    )
    result = SMTPTransport(options).send(
        "recipient@example.com",
        "<one@example.com>",
        dict(subject="Resumen", text="Prueba", html="<p>Prueba</p>"),
    )
    assert result.outcome == expected
    sensitive = [s for verb, s in tls_relay.commands if verb in {"AUTH", "MAIL", "DATA"}]
    assert sensitive == ([True] * 3 if expected == "aceptada" else [])
