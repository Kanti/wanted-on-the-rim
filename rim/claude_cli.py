"""Download the Claude Code CLI into the data directory.

The CLI is not part of the Docker image, because its license does not permit that everybody distributes it.
"""

import asyncio
import base64
import hashlib
import logging
import os
import platform
import shutil
import tarfile

import aiohttp

from . import config

log = logging.getLogger(__name__)

VERSION = "2.1.356"
CHECKSUMS = {
    "linux-x64": "2W8x6NR8us99lXuCtbO4Uh78MgkbZF6HUWifwXgqMH/tpctJkHs0KTwYgF6cfM1V+AaYB41bNuLNuaSXu8ztIg==",
    "linux-arm64": "bHduv7xyHNhylRbFt31xNdbvCVSKyE0CA05vvMjupdlDqO4lzwAS7EVnQ8v5s8rQnPy6SL2eYLa3ePFgaguN7w==",
}
URL = "https://registry.npmjs.org/@anthropic-ai/claude-code-{0}/-/claude-code-{0}-{1}.tgz"


def _target():
    machine = {"x86_64": "x64", "amd64": "x64", "aarch64": "arm64", "arm64": "arm64"}.get(platform.machine().lower())
    return f"{platform.system().lower()}-{machine}"


def _unpack(archive, binary):
    with tarfile.open(archive) as tar:
        member = next(m for m in tar if m.isfile() and m.name in ("package/claude", "package/bin/claude"))
        with tar.extractfile(member) as source, open(f"{binary}.part", "wb") as goal:
            shutil.copyfileobj(source, goal, 2 ** 20)
    os.chmod(f"{binary}.part", 0o755)
    os.replace(f"{binary}.part", binary)


async def install():
    """Return the path of the CLI. Download it if the player gave a token and there is no CLI yet."""
    if config.CLAUDE_BIN:
        return config.CLAUDE_BIN
    found = shutil.which("claude")
    if found or not config.CLAUDE_TOKEN:
        return found or ""
    target = _target()
    if target not in CHECKSUMS:
        log.warning("There is no Claude Code CLI for %s.", target)
        return ""
    folder = config.DATA.resolve() / "claude" / "bin"
    binary = folder / f"claude-{VERSION}"
    if binary.exists():
        return str(binary)
    folder.mkdir(parents=True, exist_ok=True)
    archive = folder / "download.tgz"
    log.info("Download of the Claude Code CLI %s starts.", VERSION)
    checksum = hashlib.sha512()
    try:
        async with aiohttp.ClientSession(trust_env=True, timeout=aiohttp.ClientTimeout(total=900)) as session:
            async with session.get(URL.format(target, VERSION), raise_for_status=True) as response:
                with open(archive, "wb") as file:
                    async for part in response.content.iter_chunked(2 ** 20):
                        checksum.update(part)
                        file.write(part)
        if base64.b64encode(checksum.digest()).decode() != CHECKSUMS[target]:
            raise ValueError("the checksum of the download is wrong")
        await asyncio.to_thread(_unpack, archive, binary)
    finally:
        archive.unlink(missing_ok=True)
    for old in folder.glob("claude-*"):
        if old != binary:
            old.unlink()
    log.info("The Claude Code CLI is ready.")
    return str(binary)
