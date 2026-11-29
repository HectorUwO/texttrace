"""Consultas a GPTZero y Pangram, y la regla que combina sus resultados."""

import asyncio
import time
import hashlib
import logging
import math
import re
from collections.abc import Awaitable, Callable
from statistics import fmean
from typing import Any

import httpx

import fallback
import sampling
import settings
import store

GPTZERO_URL = "https://api.gptzero.me/v2/predict/text"
GPTZERO_USAGE_URL = "https://api.gptzero.me/v3/usage-stats"
PANGRAM_URL = "https://text.api.pangram.com/v3"
PANGRAM_BALANCE_URL = "https://text.external-api.pangram.com/balance"

TIMEOUT = httpx.Timeout(50.0, connect=10.0)
# Hacia fuera los detectores no llevan nombre propio: ni la página ni las
# respuestas del servicio dicen qué hay detrás de cada uno.
NAMES = {"gptzero": "Detector A", "pangram": "Detector B"}
PUBLIC_IDS = {"gptzero": "a", "pangram": "b"}

logger = logging.getLogger("texttrace")

_WORD = re.compile(r"[^\W_]+(?:['’-][^\W_]+)*")
_SENTENCE = re.compile(r"[^\s.!?…][^.!?…\n]*[.!?…]*[\"'»”’)\]]*")

Detector = dict[str, Any]


class NoDetectorAvailable(Exception):
    """Ningún detector está configurado."""


def count_words(text: str) -> int:
    return len(_WORD.findall(text))


def level_for(score: float) -> str:
    """Los mismos cortes que usa la página: 35 y 60."""
    if score >= 60:
        return "high"

    return "medium" if score > 35 else "low"


def _percent(value: Any) -> float:
    try:
        number = float(value) * 100
    except (TypeError, ValueError):
        return 0.0

    return round(min(100.0, max(0.0, number)), 1)


def split_sentences(text: str) -> list[str]:
    """Frases como fragmentos literales del texto, para poder marcarlas."""
    return [match.group().strip() for match in _SENTENCE.finditer(text) if match.group().strip()]


def _detector(engine: str, status: str = "ok", **fields: Any) -> Detector:
    return {
        "id": engine,
        "name": NAMES[engine],
        "status": status,
        "ai_score": None,
        "label": None,
        "detail": None,
        "cached": False,
        **fields,
    }


def _failure(engine: str, error: Exception) -> Detector:
    name = NAMES[engine]

    if isinstance(error, httpx.HTTPStatusError):
        code = error.response.status_code

        if code in (401, 402, 403):
            detail = f"{name} rechazó la clave o la cuenta no tiene crédito."
        elif code == 429:
            detail = f"{name} recibió demasiadas consultas. Espera un momento."
        else:
            detail = f"{name} respondió con el error {code}."
    elif isinstance(error, httpx.TimeoutException):
        detail = f"{name} tardó demasiado en responder."
    elif isinstance(error, httpx.HTTPError):
        detail = f"No se pudo conectar con {name}."
    else:
        detail = f"{name} devolvió una respuesta que no se pudo leer."

    # La causa real se queda en la bitácora del servicio.
    logger.warning("Fallo de %s: %s", engine, detail)

    return _detector(engine, "error", detail=f"{name} no está disponible en este momento.")


async def _consult(
    engine: str,
    text: str,
    words: int,
    cost_usd: float,
    within_budget: Callable[[], bool],
    call: Callable[[], Awaitable[Any]],
) -> tuple[Any, bool] | None:
    """Devuelve la respuesta (de la caché si existe) o None si se agotó el tope."""
    key = store.content_hash(text)
    cached = store.get_cached(engine, key)

    if cached is not None:
        return cached, True

    if not within_budget():
        return None

    raw = await call()
    store.put_cached(engine, key, raw)
    store.record_usage(engine, words, cost_usd)

    return raw, False


# --- GPTZero ---------------------------------------------------------------

_GPTZERO_LABELS = {
    "human": "Humano",
    "human_only": "Humano",
    "ai": "IA",
    "ai_only": "IA",
    "mixed": "Mixto",
}


def _parse_gptzero(raw: Any) -> Detector:
    document = raw["documents"][0]
    probabilities = document.get("class_probabilities") or {}

    if probabilities:
        # Un documento «mixto» cuenta la mitad: queda en la zona de duda.
        score = _percent(
            float(probabilities.get("ai", 0)) + 0.5 * float(probabilities.get("mixed", 0))
        )
    else:
        score = _percent(document.get("completely_generated_prob", 0))

    predicted = str(
        document.get("predicted_class") or document.get("document_classification") or ""
    ).lower()

    return _detector(
        "gptzero",
        ai_score=score,
        label=_GPTZERO_LABELS.get(predicted),
        _sentences=[
            {"text": item["sentence"], "score": _percent(item.get("generated_prob", 0))}
            for item in document.get("sentences") or []
            if item.get("sentence")
        ],
    )


async def gptzero(client: httpx.AsyncClient, text: str) -> Detector:
    if not settings.GPTZERO_API_KEY:
        return _detector("gptzero", "skipped", detail=f"{NAMES['gptzero']} no está disponible.")

    words = count_words(text)

    def within_budget() -> bool:
        used = store.usage_totals().get("gptzero", {}).get("words", 0)
        return used + words <= settings.GPTZERO_BUDGET_WORDS

    async def call() -> Any:
        response = await client.post(
            GPTZERO_URL,
            headers={"x-api-key": settings.GPTZERO_API_KEY, "Accept": "application/json"},
            json={"document": text, "multilingual": True},
        )
        response.raise_for_status()
        return response.json()

    try:
        started = time.perf_counter()
        outcome = await _consult("gptzero", text, words, 0.0, within_budget, call)

        if outcome is None:
            return _detector(
                "gptzero", "budget", detail=f"{NAMES['gptzero']} no está disponible en este momento."
            )

        raw, cached = outcome
        elapsed = None if cached else round((time.perf_counter() - started) * 1000)
        return {**_parse_gptzero(raw), "cached": cached, "elapsed_ms": elapsed}
    except Exception as error:  # noqa: BLE001 - un proveedor caído no debe tirar al otro
        return _failure("gptzero", error)


# --- Pangram ---------------------------------------------------------------

_PANGRAM_LABELS = {
    "ai": "IA",
    "human": "Humano",
    "mixed": "Mixto",
    "ai-assisted": "Asistido por IA",
}


def _window_score(window: dict[str, Any]) -> float:
    if window.get("ai_assistance_score") is not None:
        return _percent(window["ai_assistance_score"])

    label = str(window.get("label", "")).lower()

    if "assist" in label:
        return 55.0

    return 95.0 if "ai" in label else 5.0


def _parse_pangram(raw: Any) -> Detector:
    # El texto asistido (humano y luego editado por IA) cuenta la mitad.
    score = _percent(
        float(raw["fraction_ai"]) + 0.5 * float(raw.get("fraction_ai_assisted") or 0)
    )
    short = str(raw.get("prediction_short") or "")

    return _detector(
        "pangram",
        ai_score=score,
        label=_PANGRAM_LABELS.get(short.lower(), short or None),
        _windows=[
            {
                "text": window.get("text", ""),
                "start": window.get("start_index"),
                "end": window.get("end_index"),
                "score": _window_score(window),
            }
            for window in raw.get("windows") or []
        ],
    )


def pangram_cost(words: int) -> float:
    """Pangram cobra por bloques de 100 palabras; se supone redondeo hacia arriba."""
    return math.ceil(words / 100) * settings.PANGRAM_USD_PER_100_WORDS


async def pangram(client: httpx.AsyncClient, text: str) -> Detector:
    if not settings.PANGRAM_API_KEY:
        return _detector("pangram", "skipped", detail=f"{NAMES['pangram']} no está disponible.")

    words = count_words(text)
    cost = pangram_cost(words)

    def within_budget() -> bool:
        spent = store.usage_totals().get("pangram", {}).get("cost_usd", 0.0)
        return spent + cost <= settings.PANGRAM_BUDGET_USD + 1e-9

    async def call() -> Any:
        response = await client.post(
            PANGRAM_URL,
            headers={"x-api-key": settings.PANGRAM_API_KEY},
            json={"text": text},
        )
        response.raise_for_status()
        return response.json()

    try:
        started = time.perf_counter()
        outcome = await _consult("pangram", text, words, cost, within_budget, call)

        if outcome is None:
            return _detector(
                "pangram", "budget", detail=f"{NAMES['pangram']} no está disponible en este momento."
            )

        raw, cached = outcome
        elapsed = None if cached else round((time.perf_counter() - started) * 1000)
        return {**_parse_pangram(raw), "cached": cached, "elapsed_ms": elapsed}
    except Exception as error:  # noqa: BLE001
        return _failure("pangram", error)


# --- Respuestas simuladas --------------------------------------------------


def _pseudo(seed: str) -> float:
    return int(hashlib.sha256(seed.encode("utf-8")).hexdigest()[:8], 16) % 101


def _mock(engine: str, text: str) -> Detector:
    sentences = split_sentences(text)
    scores = [_pseudo(f"{engine}:{sentence}") for sentence in sentences]
    score = round(fmean(scores), 1) if scores else 50.0
    label = {"high": "IA", "medium": "Mixto", "low": "Humano"}[level_for(score)]
    detector = _detector(engine, ai_score=score, label=label)

    if engine == "gptzero":
        detector["_sentences"] = [
            {"text": sentence, "score": value} for sentence, value in zip(sentences, scores)
        ]
    else:
        detector["_windows"] = [
            {"text": sentence, "start": None, "end": None, "score": value}
            for sentence, value in zip(sentences, scores)
        ]

    return detector


# --- Combinación -----------------------------------------------------------


def _window_for(windows: list[dict[str, Any]], sentence: str, start: int) -> float | None:
    middle = start + len(sentence) // 2

    for window in windows:
        if (
            isinstance(window["start"], int)
            and isinstance(window["end"], int)
            and window["start"] <= middle < window["end"]
        ):
            return window["score"]

    for window in windows:
        if sentence in window["text"]:
            return window["score"]

    return None


# Pangram pesa el doble: en las pruebas resistió mejor las paráfrasis y los humanizadores.
WEIGHTS = {"gptzero": 1.0, "pangram": 2.0}


# Lo que pesa la estimación de respaldo: la mitad que el detector que menos pesa.
FALLBACK_WEIGHT = 0.5
_FALLBACK_NOTE = (
    "{name} no respondió: esta puntuación es una estimación de respaldo, menos fiable que un detector."
)


def _weight(detector: Detector) -> float:
    return FALLBACK_WEIGHT if detector.get("fallback") else WEIGHTS[detector["id"]]


def _fallback_detector(original: Detector, estimate: dict[str, Any]) -> Detector:
    name = NAMES[original["id"]]

    return _detector(
        original["id"],
        name=f"{name} (respaldo)",
        ai_score=estimate["ai_score"],
        label=estimate.get("label"),
        detail=_FALLBACK_NOTE.format(name=name),
        cached=estimate.get("cached", False),
        elapsed_ms=estimate.get("elapsed_ms"),
        fallback=True,
    )


def _one_missing(detectors: list[Detector]) -> Detector | None:
    """El detector que falló, solo si el otro sí respondió."""
    missing = [detector for detector in detectors if detector["status"] != "ok"]

    return missing[0] if len(missing) == 1 and len(detectors) == 2 else None


async def _with_fallback(text: str, detectors: list[Detector]) -> list[Detector]:
    missing = _one_missing(detectors)
    estimate = await fallback.estimate(missing["id"], text) if missing else None

    if estimate is None:
        return detectors

    return [
        _fallback_detector(detector, estimate) if detector is missing else detector
        for detector in detectors
    ]


def _with_cached_fallback(text: str, detectors: list[Detector]) -> list[Detector]:
    missing = _one_missing(detectors)
    estimate = fallback.cached(missing["id"], text) if missing else None

    if estimate is None:
        return detectors

    return [
        _fallback_detector(detector, estimate | {"cached": True}) if detector is missing else detector
        for detector in detectors
    ]


def _weighted(pairs: list[tuple[float | None, float]]) -> float:
    valid = [(score, weight) for score, weight in pairs if score is not None]
    total = sum(weight for _, weight in valid)
    return round(sum(score * weight for score, weight in valid) / total, 1) if total else 0.0


def combine(text: str, detectors: list[Detector], mock: bool) -> dict[str, Any]:
    """
    Regla de combinación: la puntuación global es el promedio de los detectores
    que respondieron, con el doble de peso para Pangram. Desde 60 la lectura es
    «probable IA» aunque los detectores discrepen; la discrepancia se informa aparte.
    """
    ready = [detector for detector in detectors if detector["status"] == "ok"]
    by_id = {detector["id"]: detector for detector in ready}

    gptzero_sentences = by_id.get("gptzero", {}).get("_sentences") or []
    windows = by_id.get("pangram", {}).get("_windows") or []
    base = (
        [(item["text"], item["score"]) for item in gptzero_sentences]
        if gptzero_sentences
        else [(sentence, None) for sentence in split_sentences(text)]
    )

    sentences = []
    cursor = 0

    for sentence, gptzero_score in base:
        position = text.find(sentence, cursor)
        start = position if position != -1 else cursor
        cursor = start + len(sentence) if position != -1 else cursor
        pangram_score = _window_for(windows, sentence, start) if windows else None
        scores = [score for score in (gptzero_score, pangram_score) if score is not None]

        if scores:
            sentences.append(
                {
                    "text": sentence,
                    "ai_probability": _weighted([(gptzero_score, WEIGHTS["gptzero"]), (pangram_score, WEIGHTS["pangram"])]),
                    "a": gptzero_score,
                    "b": pangram_score,
                }
            )

    levels = {level_for(detector["ai_score"]) for detector in ready}

    if len(ready) < 2 or any(detector.get("fallback") for detector in ready):
        agreement = "single"
    elif len(levels) == 1:
        agreement = "agree"
    elif levels == {"low", "high"}:
        agreement = "disagree"
    else:
        agreement = "partial"

    return {
        "ai_score": _weighted([(detector["ai_score"], _weight(detector)) for detector in ready]),
        "agreement": agreement,
        "mock": mock,
        "words": count_words(text),
        "detectors": [
            {key: value for key, value in detector.items() if not key.startswith("_")}
            | {"id": PUBLIC_IDS[detector["id"]]}
            for detector in detectors
        ],
        "sentences": sentences,
    }


async def _analyze_one(text: str) -> dict[str, Any]:
    if settings.MOCK:
        return combine(text, [_mock("gptzero", text), _mock("pangram", text)], mock=True)

    if not settings.GPTZERO_API_KEY and not settings.PANGRAM_API_KEY:
        raise NoDetectorAvailable

    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        detectors = list(await asyncio.gather(gptzero(client, text), pangram(client, text)))

    detectors = await _with_fallback(text, detectors)

    return combine(text, detectors, mock=False) if any(
        detector["status"] == "ok" for detector in detectors
    ) else {"detectors": detectors}


def _cached_one(text: str) -> dict[str, Any] | None:
    """
    El resultado de un texto que ya se analizó, reconstruido de las respuestas
    guardadas de los proveedores. No hace ninguna llamada. Sirve para emitir
    informes solo con datos que produjo este servicio.
    """
    key = store.content_hash(text)
    detectors: list[Detector] = []

    for engine, parse in (("gptzero", _parse_gptzero), ("pangram", _parse_pangram)):
        raw = store.get_cached(engine, key)

        try:
            detectors.append(
                parse(raw)
                if raw is not None
                else _detector(engine, "skipped", detail=f"{NAMES[engine]} no respondió.")
            )
        except (KeyError, TypeError, ValueError, IndexError):
            detectors.append(
                _detector(engine, "error", detail=f"{NAMES[engine]} no respondió.")
            )

    detectors = _with_cached_fallback(text, detectors)

    if not any(detector["status"] == "ok" for detector in detectors):
        return None

    return combine(text, detectors, mock=False)


async def balances() -> dict[str, Any]:
    """Saldo en cada proveedor. Estas consultas no gastan crédito."""

    async def fetch(client: httpx.AsyncClient, url: str, key: str) -> Any:
        if not key:
            return {"error": "sin clave configurada"}

        try:
            response = await client.get(url, headers={"x-api-key": key})
            response.raise_for_status()
            return response.json()
        except httpx.HTTPStatusError as error:
            return {"error": f"HTTP {error.response.status_code}"}
        except (httpx.HTTPError, ValueError):
            return {"error": "sin respuesta"}

    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        gptzero_balance, pangram_balance = await asyncio.gather(
            fetch(client, GPTZERO_USAGE_URL, settings.GPTZERO_API_KEY),
            fetch(client, PANGRAM_BALANCE_URL, settings.PANGRAM_API_KEY),
        )

    return {"gptzero": gptzero_balance, "pangram": pangram_balance}


# --- Textos largos: se analizan por fragmentos -------------------------------

_PUBLIC_WEIGHTS = {PUBLIC_IDS[engine]: weight for engine, weight in WEIGHTS.items()}


def _merge(
    text: str, parts: list[tuple[tuple[int, int], dict[str, Any]]], chosen_by: str
) -> dict[str, Any]:
    """Une los resultados de los fragmentos analizados de un mismo texto."""
    total = count_words(text)
    fragments = [
        {
            "start": start,
            "end": end,
            "words": result["words"],
            "ai_score": result["ai_score"],
            "level": level_for(result["ai_score"]),
        }
        for (start, end), result in parts
    ]
    sample = {
        "total_words": total,
        "analyzed_words": sum(fragment["words"] for fragment in fragments),
        "chosen_by": chosen_by,
        "fragments": fragments,
    }

    if len(parts) == 1:
        return parts[0][1] | {"words": total, "mixed": False, "sample": sample}

    detectors = []

    for index, base in enumerate(parts[0][1]["detectors"]):
        ready = [
            (result["detectors"][index], result["words"])
            for _, result in parts
            if result["detectors"][index]["status"] == "ok"
            and result["detectors"][index]["ai_score"] is not None
        ]

        if not ready:
            detectors.append(base)
            continue

        labels = {detector["label"] for detector, _ in ready}
        elapsed = [
            detector["elapsed_ms"] for detector, _ in ready if detector.get("elapsed_ms") is not None
        ]
        detectors.append(
            ready[0][0]
            | {
                "ai_score": round(
                    sum(detector["ai_score"] * words for detector, words in ready)
                    / sum(words for _, words in ready),
                    1,
                ),
                "label": labels.pop() if len(labels) == 1 else "Mixto",
                "cached": all(detector["cached"] for detector, _ in ready),
                "elapsed_ms": sum(elapsed) if elapsed else None,
            }
        )

    answered = [detector for detector in detectors if detector["status"] == "ok"]
    levels = {level_for(detector["ai_score"]) for detector in answered}

    if len(answered) < 2 or any(detector.get("fallback") for detector in answered):
        agreement = "single"
    elif len(levels) == 1:
        agreement = "agree"
    elif levels == {"low", "high"}:
        agreement = "disagree"
    else:
        agreement = "partial"

    return {
        "ai_score": _weighted(
            [
                (
                    detector["ai_score"],
                    FALLBACK_WEIGHT if detector.get("fallback") else _PUBLIC_WEIGHTS[detector["id"]],
                )
                for detector in answered
            ]
        ),
        "agreement": agreement,
        "mock": parts[0][1]["mock"],
        "words": total,
        "detectors": detectors,
        "sentences": [
            sentence
            for _, result in sorted(parts, key=lambda part: part[0][0])
            for sentence in result["sentences"]
        ],
        # Un fragmento con indicios de IA y otro sin ellos: el texto mezcla orígenes.
        "mixed": {"low", "high"} <= {fragment["level"] for fragment in fragments},
        "sample": sample,
    }


async def analyze(text: str) -> dict[str, Any]:
    """Analiza el texto completo o, si pasa de 150 palabras, solo fragmentos."""
    if not sampling.needs_sampling(text):
        result = await _analyze_one(text)
        return result | {"mixed": False, "sample": None} if "ai_score" in result else result

    plan = await sampling.choose(text)
    main = await _analyze_one(text[plan.main[0] : plan.main[1]])

    if "ai_score" not in main:
        return main

    parts = [(plan.main, main)]
    used = []

    # Resultado negativo: se prueban dos trozos más de partes no revisadas.
    if level_for(main["ai_score"]) == "low":
        spans = sampling.extras(text, plan)
        results = await asyncio.gather(*(_analyze_one(text[start:end]) for start, end in spans))

        for span, result in zip(spans, results):
            if "ai_score" in result:
                parts.append((span, result))
                used.append(span)

    sampling.remember(text, plan, used)

    return _merge(text, parts, plan.by)


def cached_analysis(text: str) -> dict[str, Any] | None:
    """El último análisis de un texto, reconstruido de la caché. No hace llamadas."""
    if not sampling.needs_sampling(text):
        result = _cached_one(text)
        return result | {"mixed": False, "sample": None} if result else None

    saved = sampling.last(text)

    if not saved:
        return None

    main = _cached_one(text[saved["main"][0] : saved["main"][1]])

    if main is None:
        return None

    parts = [(saved["main"], main)]

    for start, end in saved["extras"]:
        result = _cached_one(text[start:end])

        if result is not None:
            parts.append(((start, end), result))

    return _merge(text, parts, saved["by"])
