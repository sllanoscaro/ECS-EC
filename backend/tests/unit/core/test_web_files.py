"""Exported pages opened without the final slash stay on the origin that the browser is using."""

from ecs_ec.main import WebFiles
from fastapi import FastAPI
import httpx
import pytest


@pytest.mark.parametrize(
    ("path", "location"),
    [
        ("/notificaciones?entrega=1", "/notificaciones/?entrega=1"),
        ("/notificaciones", "/notificaciones/"),
        ("//notificaciones", "/notificaciones/"),
    ],
)
async def test_final_slash_redirect_never_names_a_scheme_or_host(tmp_path, path, location):
    """An absolute http URL would send the e-mail link through one unencrypted request."""
    (tmp_path / "notificaciones").mkdir()
    (tmp_path / "notificaciones/index.html").write_text("ok")
    app = FastAPI()
    app.mount("/", WebFiles(directory=tmp_path, html=True))
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://internal"
    ) as client:
        response = await client.get("http://internal" + path)
        assert response.status_code == 307
        assert response.headers["location"] == location
