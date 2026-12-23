"""Settings. All settings come from environment variables."""

import os
from pathlib import Path


def _flag(name, default=False):
    return os.environ.get(name, "1" if default else "0").lower() in ("1", "true", "yes", "ja")


DATA = Path(os.environ.get("RIM_DATA", "data"))
PORT = int(os.environ.get("RIM_PORT", "8000"))
PASSWORD = os.environ.get("RIM_PASSWORD", "")

# The order of the brains. The game uses the next brain if one brain fails.
BRAINS = [b.strip() for b in os.environ.get("RIM_BRAINS", "local,claude").split(",") if b.strip()]
LOCAL_URL = os.environ.get("RIM_LOCAL_URL", "").rstrip("/")
LOCAL_MODEL = os.environ.get("RIM_LOCAL_MODEL", "local")
LOCAL_TIMEOUT = float(os.environ.get("RIM_LOCAL_TIMEOUT", "20"))
CLAUDE_BIN = os.environ.get("RIM_CLAUDE_BIN", "")
CLAUDE_TOKEN = os.environ.get("CLAUDE_CODE_OAUTH_TOKEN", "")
CLAUDE_FAST = os.environ.get("RIM_CLAUDE_FAST", "haiku")
CLAUDE_GOOD = os.environ.get("RIM_CLAUDE_GOOD", "sonnet")
# Number of started processes for each model that wait for the next prompt. Each process uses about 200 MB of memory.
CLAUDE_READY = max(1, int(os.environ.get("RIM_CLAUDE_READY", "2")))

SPEECH = _flag("RIM_SPEECH", True)
SPEECH_THREADS = int(os.environ.get("RIM_SPEECH_THREADS", "2"))

# Seconds that a player has to stop an action after the spoken confirmation.
OBJECTION_TIME = float(os.environ.get("RIM_OBJECTION_TIME", "2.0"))
# Seconds without an action before the game master calls somebody.
HESITATION_FIGHT = float(os.environ.get("RIM_HESITATION_FIGHT", "30"))
HESITATION_EXPLORE = float(os.environ.get("RIM_HESITATION_EXPLORE", "90"))
MAX_GAMES = int(os.environ.get("RIM_MAX_GAMES", "4"))
