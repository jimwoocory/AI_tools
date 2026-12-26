import json
import os
from dataclasses import replace

import pytest
from conftest import connect, run
from cryptography.fernet import Fernet

from app.backup import backup, restore
from app.gateway import decrypt
from app.models import Model

BASE = "https://test.invalid/v1"


@pytest.mark.parametrize("external", [True, False])
def test_online_backup_preserves_private_files_and_model(config, tmp_path, external):
    if external:
        config = replace(config, secret=Fernet.generate_key().decode())
    snapshot = tmp_path / "快照"
    recovered = tmp_path / "新工作区"
    with connect(config) as c:
        model = c.post(
            "/api/models",
            json={"name": "演示模型", "model": "test", "api_key": "sample-key", "api_base": BASE},
        ).json()
        doc = c.post("/api/documents", files={"file": ("hello.txt", "第一份文档")}).json()
        item = run(c, tool_id="count", file_ids=[doc["id"]])
        backup(config, snapshot)
        with pytest.raises(ValueError, match="已存在"):
            backup(config, snapshot)
        c.delete("/api/documents/" + doc["id"])
        assert c.get("/api/documents/" + doc["id"]).status_code == 404
    assert (snapshot / "workspace.key").exists() != external
    if external:
        with pytest.raises(ValueError, match="需要"):
            restore(replace(config, secret=""), snapshot, recovered)
        with pytest.raises(ValueError, match="不匹配"):
            restore(replace(config, secret=Fernet.generate_key().decode()), snapshot, recovered)
    assert not recovered.exists()
    restore(config, snapshot, recovered)
    with pytest.raises(ValueError, match="已存在"):
        restore(config, snapshot, recovered)
    if os.name == "posix":
        assert recovered.stat().st_mode & 0o077 == 0
        assert (recovered / "workspace.db").stat().st_mode & 0o077 == 0
    with connect(replace(config, data=recovered)) as c:
        assert c.get("/api/documents/" + doc["id"]).json()["text"] == "第一份文档"
        assert c.get("/api/runs/" + item["id"]).json()["output"] == item["output"]
        with c.app.state.factory() as db:
            assert decrypt(db.get(Model, model["id"]), c.app.state.cipher) == "sample-key"


def test_corrupt_or_missing_backup_leaves_no_destination(config, tmp_path):
    path = tmp_path / "one"
    new = tmp_path / "two"
    with pytest.raises(ValueError, match="未找到"):
        backup(config, path)
    with connect(config):
        backup(config, path)
    manifest = json.loads((path / "backup.json").read_text())
    assert set(manifest) == {"key", "database", "format", "created"}
    (path / "workspace.db").write_bytes(b"incomplete")
    with pytest.raises(ValueError, match="不完整"):
        restore(config, path, new)
    assert not new.exists()
