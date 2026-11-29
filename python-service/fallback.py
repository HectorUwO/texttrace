"""Estimación de respaldo cuando uno de los dos detectores no responde.

La hace el modelo de lenguaje del evaluador. No es un detector entrenado para
esta tarea: su puntuación es menos fiable y por eso pesa menos en el resultado.
"""

import asyncio
import logging
import time
from typing import Any

import settings
import store

ENGINE_PREFIX = "fallback-"
TIMEOUT = 20
LABELS = ("Humano", "Mixto", "IA")

logger = logging.getLogger("texttrace")

_PROMPT = """Estima la probabilidad de que el siguiente texto haya sido generado por una inteligencia artificial y no escrito por una persona. Fíjate en la uniformidad de las oraciones, las fórmulas de transición, la falta de detalles concretos o personales, los errores naturales de quien escribe y la voz propia. Sé prudente: si no hay señales claras, no des una puntuación extrema.

Responde únicamente con JSON: {{"puntuacion": número de 0 a 100, "clasificacion": "Humano" | "Mixto" | "IA"}}

Texto:
{text}"""


def cached(engine: str, text: str) -> dict[str, Any] | None:
    return store.get_cached(ENGINE_PREFIX + engine, store.content_hash(text))


async def estimate(engine: str, text: str) -> dict[str, Any] | None:
    """Puntuación de 0 a 100 para ocupar el lugar de `engine`. None si no se pudo."""
    saved = cached(engine, text)

    if saved is not None:
        return saved | {"cached": True}

    if settings.MOCK:
        return None

    try:
        import assess  # import tardío: depende del cliente de Google

        started = time.perf_counter()
        model = settings.FALLBACK_MODEL or settings.ASSESSMENT_MODEL
        response = await asyncio.wait_for(
            assess._generate_with(model, _PROMPT.format(text=text), False), TIMEOUT
        )
        data = assess._parse_json(response.text or "")
        score = round(max(0.0, min(100.0, float(data["puntuacion"]))), 1)
    except Exception as error:  # noqa: BLE001 - sin respaldo, se sigue con un solo detector
        logger.warning("La estimación de respaldo no respondió: %s", error)
        return None

    label = data.get("clasificacion")
    result = {
        "ai_score": score,
        "label": label if label in LABELS else None,
        "elapsed_ms": round((time.perf_counter() - started) * 1000),
    }
    store.put_cached(ENGINE_PREFIX + engine, store.content_hash(text), result)
    store.record_usage("fallback", 0, 0.0)

    return result | {"cached": False}
