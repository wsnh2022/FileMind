import json, sys, os
from pathlib import Path

if getattr(sys, 'frozen', False):
    # PyInstaller: bundled read-only files live in sys._MEIPASS
    # Writable runtime files (data/, logs/, config/) live next to the exe
    _bundle  = Path(sys._MEIPASS)
    _runtime = Path(os.path.dirname(sys.executable))
    _runtime_cfg = _runtime / "config" / "settings.json"
    # Seed a writable config next to the exe on first run
    if not _runtime_cfg.exists():
        _runtime_cfg.parent.mkdir(parents=True, exist_ok=True)
        import shutil as _shutil
        _shutil.copy(_bundle / "config" / "settings.json", _runtime_cfg)
    CONFIG_PATH = _runtime_cfg
else:
    _bundle  = Path(__file__).parent
    _runtime = Path(__file__).parent
    CONFIG_PATH = _bundle / "config" / "settings.json"
with open(CONFIG_PATH) as f:
    _cfg = json.load(f)

OPENROUTER_API_KEY = _cfg["openrouter_api_key"]
LLM_MODEL          = _cfg.get("model", "meta-llama/llama-3.3-70b-instruct")
BACKEND_PORT       = _cfg.get("backend_port", 8787)
MODEL_PATH         = str(_bundle  / _cfg.get("model_path", "models"))
DB_PATH            = str(_runtime / _cfg.get("db_path",    "data"))
LOG_DIR            = str(_runtime / "logs")
