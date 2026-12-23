import asyncio
import base64
import hashlib
import io
import tarfile

import pytest
from aiohttp import web

from rim import claude_cli, config


def archive(content):
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
        info = tarfile.TarInfo("package/claude")
        info.size = len(content)
        tar.addfile(info, io.BytesIO(content))
    return buffer.getvalue()


@pytest.fixture
def install(tmp_path, monkeypatch):
    data = archive(b"#!/bin/sh\necho hello\n")
    monkeypatch.setattr(config, "DATA", tmp_path)
    monkeypatch.setattr(config, "CLAUDE_BIN", "")
    monkeypatch.setattr(config, "CLAUDE_TOKEN", "test")
    monkeypatch.setattr(claude_cli.shutil, "which", lambda name: None)
    monkeypatch.setattr(claude_cli, "_target", lambda: "linux-x64")

    def run(checksum=None):
        async def go():
            app = web.Application()
            app.router.add_get("/cli.tgz", lambda request: web.Response(body=data))
            runner = web.AppRunner(app)
            await runner.setup()
            site = web.TCPSite(runner, "127.0.0.1", 0)
            await site.start()
            monkeypatch.setattr(claude_cli, "URL", f"http://127.0.0.1:{site._server.sockets[0].getsockname()[1]}/cli.tgz")
            monkeypatch.setitem(claude_cli.CHECKSUMS, "linux-x64", checksum or base64.b64encode(hashlib.sha512(data).digest()).decode())
            try:
                return await claude_cli.install()
            finally:
                await runner.cleanup()
        return asyncio.run(go())
    return run


def test_download(install, tmp_path):
    path = install()
    assert open(path, "rb").read().startswith(b"#!/bin/sh")
    assert [p.name for p in (tmp_path / "claude" / "bin").iterdir()] == [f"claude-{claude_cli.VERSION}"]


def test_wrong_checksum(install, tmp_path):
    with pytest.raises(ValueError):
        install("wrong")
    assert not list((tmp_path / "claude" / "bin").iterdir())


def test_no_download_without_token(install, monkeypatch):
    monkeypatch.setattr(config, "CLAUDE_TOKEN", "")
    assert install() == ""
