import json, sys, os
from pathlib import Path

def get_base_dir():
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(__file__)

BASE_DIR = Path(get_base_dir())
CONFIG_PATH = BASE_DIR.parent / "config" / "settings.json"

with open(CONFIG_PATH) as f:
    _cfg = json.load(f)

OPENROUTER_API_KEY = _cfg["openrouter_api_key"]
BACKEND_PORT       = _cfg.get("backend_port", 8787)
MODEL_PATH         = str(BASE_DIR / _cfg.get("model_path", "./models"))
DB_PATH            = str(BASE_DIR / _cfg.get("db_path", "./data"))
