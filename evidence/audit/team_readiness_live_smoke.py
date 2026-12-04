"""Synthetic real-HTTP smoke over loopback Uvicorn and Firebase emulators only."""

import json
import os
import socket
import threading
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, cast
from uuid import uuid4

import httpx
import uvicorn
from firebase_admin import auth  # type: ignore[import-untyped]

from api.bootstrap import create_emulator_app
from api.demo import synthetic_receipt
from api.domain.models import Actor, Role
from api.settings import Settings
from api.worker import tick


def main() -> None:
    app = create_emulator_app(
        Settings(
            app_env="test",
            demo_enabled=True,
            llm_mode="fake",
            firebase_project_id="demo-selleros-local",
        )
    )
    sid = "smoke-" + uuid4().hex
    root = app.state.commerce.repo.client.collection("sellers").document(sid)
    tokens: dict[str, str] = {}
    uids: dict[str, str] = {}
    checks: list[str] = []
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.bind(("127.0.0.1", 0))
    address = f"http://127.0.0.1:{sock.getsockname()[1]}"
    server = uvicorn.Server(
        uvicorn.Config(
            app,
            log_level="critical",
            access_log=False,
            proxy_headers=False,
            timeout_graceful_shutdown=5,
        )
    )
    thread = threading.Thread(
        target=server.run, kwargs={"sockets": [sock]}, daemon=True
    )
    try:
        with httpx.Client(trust_env=False, timeout=10) as client:
            for role in ("owner", "staff"):
                uid = role + "-" + uuid4().hex
                email = f"synthetic-{uid}@example.invalid"
                password = "synthetic-emulator-only-password"
                auth.create_user(
                    uid=uid, email=email, password=password, app=app.state.firebase_app
                )
                root.collection("members").document(uid).set({"role": role})
                response = client.post(
                    f"http://{os.environ['FIREBASE_AUTH_EMULATOR_HOST']}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword",
                    params={"key": "synthetic-api-key"},
                    json={
                        "email": email,
                        "password": password,
                        "returnSecureToken": True,
                    },
                )
                assert response.status_code == 200, "Emulator login failed"
                tokens[role] = response.json()["idToken"]
                uids[role] = uid
            thread.start()
            for _ in range(100):
                if server.started:
                    break
                assert thread.is_alive(), "Local server failed to start"
                time.sleep(0.02)
            assert server.started, "Local server startup timed out"
            base = address + f"/sellers/{sid}"
            headers = {"Authorization": "Bearer " + tokens["owner"]}
            staff = {"Authorization": "Bearer " + tokens["staff"]}

            def write(
                path: str, payload: dict[str, object], key: str, status: int = 200
            ) -> dict[str, Any]:
                result = client.post(
                    base + path,
                    json=payload,
                    headers=headers | {"Idempotency-Key": key},
                )
                assert result.status_code == status, (
                    path,
                    result.status_code,
                    result.json().get("code"),
                )
                return cast(dict[str, Any], result.json())

            assert client.get(address + "/health").status_code == 200
            assert client.get(base + "/orders").status_code == 401
            assert (
                client.get(
                    address + f"/sellers/other-{sid}/orders", headers=headers
                ).status_code
                == 404
            )
            checks.append("health, missing authentication and cross-tenant denial")
            product_body = {
                "name": "Synthetic Box",
                "price_paisa": 500000,
                "floor_price_paisa": 470000,
                "unit_cost_paisa": 300000,
                "stock": 5,
            }
            denied = client.post(
                base + "/products",
                json=product_body,
                headers=staff | {"Idempotency-Key": "staff-denied"},
            )
            assert denied.status_code == 403
            product = write("/products", product_body, "product", 201)
            assert (
                write("/products", product_body, "product", 201)["id"] == product["id"]
            )
            assert client.get(base + "/products", headers=staff).status_code == 200
            checks.append("owner catalog, staff permissions and idempotent replay")
            order = write(
                "/orders",
                {
                    "customer_id": "synthetic-customer",
                    "items": [{"product_id": product["id"], "quantity": 1}],
                    "payment_mode": "PREPAID",
                    "confirmed": True,
                },
                "order",
                201,
            )
            assert order["total_paisa"] == 500000
            assert (
                client.post(
                    base + f"/orders/{order['id']}/approve-dispatch",
                    json={"expected_version": order["version"]},
                    headers=headers | {"Idempotency-Key": "unpaid-approval"},
                ).status_code
                == 409
            )
            upload = client.post(
                base + "/evidence",
                content=synthetic_receipt("live-http-smoke"),
                headers=headers
                | {"Idempotency-Key": "receipt", "Content-Type": "image/png"},
            )
            assert upload.status_code == 201
            evidence_id = upload.json()["id"]
            assert "file_ref" not in upload.json()
            assert (
                client.get(base + f"/evidence/{evidence_id}/content").status_code == 401
            )
            assert (
                client.get(
                    base + f"/evidence/{evidence_id}/content", headers=headers
                ).status_code
                == 200
            )
            timestamp = datetime.now(UTC).isoformat()
            reference = "SMOKE-" + uuid4().hex
            claim = write(
                f"/orders/{order['id']}/claims",
                {
                    "expected_version": order["version"],
                    "reference": reference,
                    "amount_paisa": 500000,
                    "timestamp": timestamp,
                    "evidence_id": evidence_id,
                    "sender_last4": "1234",
                },
                "claim",
                201,
            )
            owner = Actor(uids["owner"], sid, Role.OWNER)
            tick(app.state.jobs, app.state.commerce, owner)
            held = client.get(base + f"/orders/{order['id']}", headers=headers).json()
            assert held["payment_status"] != "VERIFIED"
            assert (
                client.post(
                    base + f"/orders/{order['id']}/approve-dispatch",
                    json={"expected_version": held["version"]},
                    headers=headers | {"Idempotency-Key": "receipt-only-approval"},
                ).status_code
                == 409
            )
            checks.append("private receipt intake and screenshot-only payment hold")
            write(
                "/statements/import",
                {
                    "source": "csv",
                    "csv_text": f"txn_id,amount,timestamp,sender_last4\n{reference},5000,{timestamp},1234\n",
                },
                "merchant-record",
                201,
            )
            tick(app.state.jobs, app.state.commerce, owner)
            paid = client.get(base + f"/orders/{order['id']}", headers=headers).json()
            assert paid["payment_status"] == "VERIFIED"
            write(
                f"/orders/{order['id']}/approve-dispatch",
                {"expected_version": paid["version"]},
                "approve",
            )
            approved = client.get(
                base + f"/orders/{order['id']}", headers=headers
            ).json()
            dispatched = write(
                f"/orders/{order['id']}/dispatch",
                {"expected_version": approved["version"]},
                "dispatch",
            )
            shipment = client.get(
                base + f"/orders/{order['id']}/shipment", headers=headers
            ).json()
            assert (
                dispatched["status"] == "DISPATCHED" and shipment["simulated"] is True
            )
            current_product = client.get(
                base + f"/products/{product['id']}", headers=headers
            ).json()
            assert current_product["stock"] == 4 and current_product["reserved"] == 0
            assert (
                client.get(
                    base + "/graph", params={"order_id": order["id"]}, headers=headers
                ).status_code
                == 200
            )
            assert client.get(base + "/metrics", headers=headers).status_code == 200
            assert client.get(base + "/audit", headers=headers).status_code == 200
            checks.append(
                "merchant matching, worker reconciliation, human approval, simulated dispatch and stock conservation"
            )
            with client.stream("GET", base + "/feed", headers=headers) as feed:
                assert feed.status_code == 200
                assert any(line.startswith("data:") for line in feed.iter_lines())
            checks.append("live authenticated SSE delivery and client disconnect")
            report = {
                "synthetic": True,
                "transport": "real loopback HTTP/Uvicorn with Auth/Firestore/Storage emulators",
                "scope": "backend and configured deterministic worker; frontend and real AI/provider calls excluded",
                "passed": True,
                "checks": checks,
                "claim_created": bool(claim["id"]),
                "simulated_shipments": 1,
            }
            Path("evidence/audit/team-readiness-live-smoke.json").write_text(
                json.dumps(report, indent=2) + "\n", encoding="utf-8"
            )
            print(json.dumps(report))
    finally:
        server.should_exit = True
        if thread.is_alive():
            thread.join(timeout=8)
        sock.close()
        app.state.close_resources()


if __name__ == "__main__":
    main()
