"""Caché de respuestas y registro de consumo en SQLite.

Cada respuesta de un proveedor se guarda con el hash del texto para no volver
a pagar por un texto ya analizado, y cada llamada real se anota para poder
detener el servicio al llegar al tope de gasto.
"""

import hashlib
import json
import sqlite3
import threading
from pathlib import Path
from typing import Any

_DB_PATH = Path(__file__).parent / "data" / "texttrace.sqlite"
_lock = threading.Lock()


def _connect() -> sqlite3.Connection:
    _DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(_DB_PATH)
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS cache (
            engine TEXT NOT NULL,
            content_hash TEXT NOT NULL,
            response TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (engine, content_hash)
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS usage (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            engine TEXT NOT NULL,
            words INTEGER NOT NULL,
            cost_usd REAL NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS reports (
            folio TEXT PRIMARY KEY,
            payload TEXT NOT NULL,
            signature TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    return connection


def content_hash(content: str | bytes) -> str:
    data = content.encode("utf-8") if isinstance(content, str) else content
    return hashlib.sha256(data).hexdigest()


def get_cached(engine: str, key: str) -> Any | None:
    with _lock, _connect() as connection:
        row = connection.execute(
            "SELECT response FROM cache WHERE engine = ? AND content_hash = ?",
            (engine, key),
        ).fetchone()

    return json.loads(row[0]) if row else None


def put_cached(engine: str, key: str, response: Any) -> None:
    with _lock, _connect() as connection:
        connection.execute(
            "INSERT OR REPLACE INTO cache (engine, content_hash, response) VALUES (?, ?, ?)",
            (engine, key, json.dumps(response, ensure_ascii=False)),
        )


def record_usage(engine: str, words: int, cost_usd: float) -> None:
    with _lock, _connect() as connection:
        connection.execute(
            "INSERT INTO usage (engine, words, cost_usd) VALUES (?, ?, ?)",
            (engine, words, cost_usd),
        )


def save_report(folio: str, payload: str, signature: str) -> None:
    """Guarda lo que se firmó en un informe, para poder comprobarlo después."""
    with _lock, _connect() as connection:
        connection.execute(
            "INSERT INTO reports (folio, payload, signature) VALUES (?, ?, ?)",
            (folio, payload, signature),
        )


def get_report(folio: str) -> tuple[str, str] | None:
    with _lock, _connect() as connection:
        row = connection.execute(
            "SELECT payload, signature FROM reports WHERE folio = ?", (folio,)
        ).fetchone()

    return (row[0], row[1]) if row else None


def usage_totals() -> dict[str, dict[str, float]]:
    """Llamadas reales, palabras y costo estimado por proveedor."""
    with _lock, _connect() as connection:
        rows = connection.execute(
            "SELECT engine, COUNT(*), COALESCE(SUM(words), 0), COALESCE(SUM(cost_usd), 0) "
            "FROM usage GROUP BY engine"
        ).fetchall()

    return {
        engine: {"calls": calls, "words": words, "cost_usd": round(cost, 4)}
        for engine, calls, words, cost in rows
    }
