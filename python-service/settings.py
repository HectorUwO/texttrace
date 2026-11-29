"""Configuración leída de python-service/.env. Las claves nunca salen de aquí."""

import json
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")


def _flag(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in {"1", "true", "yes", "on"}


def _number(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, "") or default)
    except ValueError:
        return default


# Con TEXTTRACE_MOCK=1 no se llama a ningún proveedor: todo es simulado.
MOCK = _flag("TEXTTRACE_MOCK")

GPTZERO_API_KEY = os.getenv("GPTZERO_API_KEY", "").strip()
PANGRAM_API_KEY = os.getenv("PANGRAM_API_KEY", "").strip()

# Topes de consumo. Al alcanzarlos, el proveedor deja de consultarse.
GPTZERO_BUDGET_WORDS = int(_number("GPTZERO_BUDGET_WORDS", 8000))
PANGRAM_BUDGET_USD = _number("PANGRAM_BUDGET_USD", 4.0)
PANGRAM_USD_PER_100_WORDS = _number("PANGRAM_USD_PER_100_WORDS", 0.05)

GOOGLE_CREDENTIALS_FILE = os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "").strip()
GOOGLE_LOCATION = os.getenv("GOOGLE_CLOUD_LOCATION", "global").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-4-hydrogen").strip()
TRANSCRIPTION_BUDGET_IMAGES = int(_number("TRANSCRIPTION_BUDGET_IMAGES", 300))
# Modelo que se usa cuando el principal responde que no tiene cuota (error 429).
FALLBACK_MODEL = os.getenv("GEMINI_FALLBACK_MODEL", "gemini-3.8-flash").strip()

# Evaluación en palabras y revisión de plagio con búsqueda de Google.
ASSESSMENT_MODEL = os.getenv("ASSESSMENT_MODEL", "gemini-4-argon").strip()
ASSESSMENT_SEARCH = os.getenv("ASSESSMENT_SEARCH", "1").strip().lower() in {"1", "true", "yes", "on"}
ASSESSMENT_BUDGET_CALLS = int(_number("ASSESSMENT_BUDGET_CALLS", 150))


def _secret(name: str) -> str:
    """
    Un secreto propio del servicio. Si no existe, se crea y se guarda en .env
    para que siga siendo el mismo al reiniciar.
    """
    key = os.getenv(name, "").strip()

    if key:
        return key

    key = secrets.token_hex(32)

    try:
        with open(Path(__file__).parent / ".env", "a", encoding="utf-8") as file:
            file.write(f"\n{name}={key}\n")
    except OSError:
        pass

    return key


# Clave con la que se firman los informes en PDF.
REPORT_SIGNING_KEY = _secret("REPORT_SIGNING_KEY")
# Clave para consultar el consumo y el saldo (encabezado X-Admin-Key).
ADMIN_KEY = _secret("ADMIN_KEY")


def google_project() -> str:
    """El proyecto de Google Cloud: el de .env o el de la cuenta de servicio."""
    project = os.getenv("GOOGLE_CLOUD_PROJECT", "").strip()

    if project or not GOOGLE_CREDENTIALS_FILE:
        return project

    try:
        with open(GOOGLE_CREDENTIALS_FILE, encoding="utf-8") as file:
            return json.load(file).get("project_id", "")
    except (OSError, ValueError):
        return ""


def transcription_ready() -> bool:
    return bool(GOOGLE_CREDENTIALS_FILE) and Path(GOOGLE_CREDENTIALS_FILE).is_file()


ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "ALLOWED_ORIGINS",
        "http://texttrace.test,https://texttrace.test,http://127.0.0.1:8000,http://localhost:8000",
    ).split(",")
    if origin.strip()
]
