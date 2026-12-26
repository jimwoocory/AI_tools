import contextlib
from dataclasses import replace

from conftest import connect, run

from app.models import Profile, Run, Usage


def test_reopen_database_recovers_interrupted_work(config):
    with connect(config) as c:
        title = "我的岛"
        assert c.patch("/api/settings", json={"name": title}).is_success
        row = run(c, text="今日工作", tool_id="count")
        with c.app.state.factory.begin() as db:
            db.get(Run, row["id"]).status = "running"
            db.get(Usage, row["id"]).status = "running"
    with connect(config) as c:
        with c.app.state.factory() as db:
            assert db.get(Profile, 1).name == title
            assert db.get(Usage, row["id"]).status == "error"
        run_row = c.get("/api/runs/" + row["id"]).json()
        assert run_row["status"] == "error" and run_row["output"] == row["output"]


def test_host_and_origin(client):
    assert client.get("/api/workspace", headers={"Host": "untrusted.invalid"}).status_code == 400
    headers = {"Origin": "https://untrusted.invalid"}
    assert client.patch("/api/settings", json={"name": "xx"}, headers=headers).status_code == 403
    assert client.post("/api/runs", json={}, headers={"X-Yunyu": "0"}).status_code == 403
    assert client.get("/api/workspace").headers["cache-control"] == "no-store"
    assert client.get("/api/unknown").status_code == 404
    assert client.get("/").status_code == 503


def test_password_gate(config):
    password = "test-pass-for-workspace"
    with connect(replace(config, password=password)) as c:
        assert c.get("/api/session").json() == {"authenticated": False, "secured": True}
        for path in ("workspace", "runs", "usage", "export"):
            assert c.get("/api/" + path).status_code == 401
        assert c.post("/api/login", json={"password": "wrong"}).status_code == 401
        r = c.post("/api/login", json={"password": password})
        assert r.is_success and "HttpOnly" in r.headers["set-cookie"]
        assert c.get("/api/workspace").is_success
        assert c.post("/api/logout").is_success
        assert c.get("/api/export").status_code == 401


def test_validation_does_not_echo_input(client):
    sensitive = "sensitive-test-value"
    r = client.post("/api/models", json={"api_key": sensitive})
    assert r.status_code == 422 and sensitive not in r.text


def test_second_instance_cannot_interrupt_active_workspace(config):
    import pytest

    with connect(config) as first:
        with pytest.raises(RuntimeError, match="已被占用"), connect(config):
            pass
        assert first.get("/api/workspace").is_success
    with connect(config) as new:
        assert new.get("/api/workspace").is_success


def test_closed_connection_before_first_frame_releases_job(client):
    import asyncio

    from app.models import uid
    from app.runs import GenerationResponse, prepare
    from app.schemas import Start

    key = uid()
    state = client.app.state

    async def drop_at_headers():
        with state.factory.begin() as db:
            plan = prepare(Start(id=key, text="取消"), state, db)
        response = GenerationResponse([plan], state)

        async def unavailable(_):
            raise OSError()

        from starlette.requests import ClientDisconnect

        with contextlib.suppress(ClientDisconnect):
            await response({"type": "http", "asgi": {"spec_version": "2.4"}}, None, unavailable)
        await asyncio.gather(*response.jobs, return_exceptions=True)

    asyncio.run(drop_at_headers())
    assert key not in state.jobs
    assert client.get("/api/runs/" + key).json()["status"] == "cancelled"
    with state.factory.begin() as db:
        assert db.get(Usage, key).status == "cancelled"
