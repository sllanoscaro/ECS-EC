"""Verify real dashboard coverage, closed costs, a stored PDF, captured mail and technical data before presenting."""

import ssl
import sys
import time
from datetime import datetime
from pathlib import Path
from io import BytesIO
from zoneinfo import ZoneInfo

import httpx
from pypdf import PdfReader

ORIGIN = "http://localhost:8770"
RECIPIENT = "sllanoscaro@gmail.com"


def check(state: Path) -> None:
    """Warm the real views and fail with a specific missing prerequisite after bounded startup polling."""
    with httpx.Client(base_url=ORIGIN + "/api/v1/", headers={"Origin": ORIGIN}, timeout=30, trust_env=False) as app:
        token = app.get("auth/csrf").raise_for_status().json()["csrf_token"]
        session = app.post("auth/login", headers={"X-CSRF-Token": token}, json={
            "email": "admin@presentacion.example.test", "password": (state / "accounts/admin").read_text().strip()
        }).raise_for_status().json()
        app.headers["X-CSRF-Token"] = session["csrf_token"]
        try:
            deadline = time.monotonic() + 150
            waiting_first_interval = False
            while True:
                dashboard = app.get("consumption/dashboard").raise_for_status().json()
                if len(dashboard["categories"]) == 7 and all(row["state"] == "available" for row in dashboard["categories"]):
                    break
                if not dashboard["series"] and not waiting_first_interval:
                    print("Esperando el primer cuarto de hora cerrado del día.", flush=True)
                    deadline = time.monotonic() + 960
                    waiting_first_interval = True
                if time.monotonic() >= deadline:
                    raise RuntimeError("El dashboard todavía no tiene cobertura completa en sus siete medidores. Revise el simulador.")
                time.sleep(3)
            cycles = app.get("costs/cycles").raise_for_status().json()["items"]
            closed = [cycle for cycle in cycles if cycle["calculation"] and cycle["calculation"]["complete_total"] is not None
                      and cycle["comparison_status"] == "available"]
            if len(closed) < 2:
                raise RuntimeError("Se requieren dos ciclos cerrados con costo completo y boleta contrastada.")
            start = max(datetime.fromisoformat(cycle["start_at"]) for cycle in closed).astimezone(ZoneInfo("America/Santiago"))
            report = app.post("reports", headers={"Idempotency-Key": f"presentation-monthly-{start:%Y-%m}"},
                json=dict(scale="mensual", year=start.year, month=start.month)).raise_for_status().json()
            identifier = report["id"]
            deadline = time.monotonic() + 90
            while report["state"] in {"pendiente", "generando"} and time.monotonic() < deadline:
                time.sleep(1)
                report = app.get(f"reports/{identifier}").raise_for_status().json()
            if report["state"] != "generado":
                raise RuntimeError(f"Reporte {identifier}: {report['state']}, {report.get('functional_reason_code')}")
            pdf = app.get(f"reports/{identifier}/download").raise_for_status()
            if len(PdfReader(BytesIO(pdf.content)).pages) != 1:
                raise RuntimeError("El reporte mensual debe tener una página.")
            print(f"Reporte mensual {start:%Y-%m}: {ORIGIN}/reportes/?reporte={identifier}")
            with httpx.Client(base_url="http://localhost:8070", trust_env=False) as mail:
                deadline = time.monotonic() + 100
                while True:
                    deliveries = app.get("notifications/deliveries").raise_for_status().json()["items"]
                    messages = mail.get("/api/v1/search", params={"query": "to:" + RECIPIENT}).raise_for_status().json()
                    if any(row["state"] == "aceptada" for row in deliveries) and messages["messages"]:
                        break
                    if time.monotonic() >= deadline:
                        raise RuntimeError("El historial y Mailpit deben confirmar la entrega SMTP al operador.")
                    time.sleep(3)
        finally:
            app.post("auth/logout").raise_for_status()
    tls = ssl.create_default_context(cafile=str(state / "observability/test/ca.crt"))
    with httpx.Client(base_url="https://localhost:3470", verify=tls, trust_env=False,
                      auth=("prog-presentacion", (state / "technical-password").read_text().strip())) as tech:
        tech.get("/grafana/api/dashboards/uid/ecs-platform").raise_for_status()
        tech.get("/grafana/api/dashboards/uid/ecs-notifications").raise_for_status()
        deadline = time.monotonic() + 90
        while True:
            logs = tech.get("/logs/loki/api/v1/query_range", params={"query": '{service_name="ecs-ec",environment="test"}',
                            "limit": 1})
            traces = tech.get("/jaeger/api/v3/trace-summaries", params={"query.serviceName": "ecs-ec", "query.searchDepth": 1})
            for response in (logs, traces):
                if response.status_code not in (502, 503, 504):
                    response.raise_for_status()
                else:
                    print(f"Esperando {response.request.url.path}: HTTP {response.status_code}", flush=True)
            if logs.is_success and traces.is_success and logs.json()["data"]["result"] and traces.json()["summaries"]:
                trace_id = traces.json()["summaries"][0]["traceId"]
                detail = tech.get(f"/jaeger/api/v3/traces/{trace_id}").raise_for_status().json()
                if detail["result"]["resourceSpans"]:
                    break
            if time.monotonic() >= deadline:
                raise RuntimeError("La presentación requiere registros en Loki y trazas en Jaeger.")
            time.sleep(3)
    print(f"Demo lista: {ORIGIN} · Mailpit: http://localhost:8070 · Grafana: https://localhost:3470/grafana/d/ecs-platform/platform?from=now-3m&to=now-1m")


if __name__ == "__main__":
    check(Path(sys.argv[1]))
