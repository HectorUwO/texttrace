"""Muestreo de textos largos.

De un texto de más de 150 palabras se analiza un fragmento de unas 150: lo
sugiere el modelo de lenguaje y, si no responde, se elige al azar. Si ese
fragmento sale negativo se analizan dos trozos más de unas 50 palabras de
partes no revisadas. El servicio recuerda qué partes revisó de cada texto, de
modo que al reenviarlo se eligen otras.
"""

import asyncio
import logging
import random
import re
from dataclasses import dataclass, field
from typing import Any

import settings
import store

ENGINE = "sampling"
SAMPLE_WORDS = 150
SAMPLE_MINIMUM = 100
EXTRA_MINIMUM = 55  # Pangram necesita al menos 50 palabras
EXTRA_LIMIT = 85
EXTRA_CUT = 65
EXTRA_SAMPLES = 2
SELECTOR_TIMEOUT = 20

logger = logging.getLogger("texttrace")

_WORD = re.compile(r"[^\W_]+(?:['’-][^\W_]+)*")
_SENTENCE = re.compile(r"[^\s.!?…][^.!?…\n]*[.!?…]*[\"'»”’)\]]*")

Span = tuple[int, int]
Sentence = tuple[int, int, int]  # inicio, fin, palabras


@dataclass
class Plan:
    main: Span
    by: str  # "model" o "random"
    history: list[Span] = field(default_factory=list)


def count_words(text: str) -> int:
    return len(_WORD.findall(text))


def needs_sampling(text: str) -> bool:
    return count_words(text) > SAMPLE_WORDS


def _sentences(text: str) -> list[Sentence]:
    found = []

    for match in _SENTENCE.finditer(text):
        words = count_words(match.group())

        if words:
            found.append((match.start(), match.end(), words))

    return found


def _cut(text: str, start: int, words: int) -> int:
    """Posición donde termina la palabra número `words` contada desde `start`."""
    end = start

    for number, match in enumerate(_WORD.finditer(text, start), start=1):
        end = match.end()

        if number >= words:
            break

    return end


def _overlaps(span: Span, others: list[Span]) -> bool:
    return any(span[0] < end and start < span[1] for start, end in others)


def _window(
    text: str,
    sentences: list[Sentence],
    first: int,
    *,
    minimum: int,
    stop_at: int,
    limit: int,
    cut_to: int,
    taken: list[Span],
) -> Span | None:
    """Oraciones seguidas desde `first`, sin pasar de `limit` palabras ni pisar `taken`."""
    start = sentences[first][0]
    end, total = start, 0

    for sentence_start, sentence_end, words in sentences[first:]:
        if _overlaps((sentence_start, sentence_end), taken) or total >= stop_at:
            break

        if total + words > limit:
            if total < minimum:  # una oración muy larga: se toma solo una parte
                end = _cut(text, sentence_start, cut_to - total)
                total = cut_to
            break

        end, total = sentence_end, total + words

    return (start, end) if total >= minimum else None


def _main_candidates(text: str, sentences: list[Sentence], taken: list[Span]) -> dict[int, Span]:
    for minimum in (SAMPLE_MINIMUM, EXTRA_MINIMUM):
        found = {}

        for index in range(len(sentences)):
            span = _window(
                text, sentences, index,
                minimum=minimum, stop_at=SAMPLE_WORDS, limit=SAMPLE_WORDS,
                cut_to=SAMPLE_WORDS, taken=taken,
            )

            if span:
                found[index] = span

        if found:
            return found

    return {}


_PROMPT = """Vas a elegir qué parte de un texto conviene revisar para estimar si lo escribió una persona o lo generó una inteligencia artificial. Solo se puede revisar un pasaje continuo de unas 150 palabras.

Elige la oración con la que debe empezar ese pasaje. Busca prosa continua y representativa del cuerpo del texto. Evita portadas, índices, títulos, listas, tablas, referencias bibliográficas, citas textuales largas, código y datos sueltos. No intentes adivinar el origen del texto: solo elige el pasaje.
{reviewed}
Solo puedes empezar en una de estas oraciones: {allowed}.

Responde únicamente con JSON: {{"inicio": número de la oración}}

Oraciones numeradas:
{listing}"""


async def _suggest(
    text: str, sentences: list[Sentence], candidates: dict[int, Span], history: list[Span]
) -> int | None:
    """Pide al modelo de lenguaje la oración inicial. None si no hay respuesta útil."""
    if settings.MOCK or not candidates:
        return None

    try:
        import assess  # import tardío: depende del cliente de Google

        # En textos muy largos basta el inicio de cada oración para elegir.
        shown = 300 if len(sentences) <= 150 else 120
        listing = "\n".join(
            f"[{number}] {text[start:end].strip()[:shown]}"
            for number, (start, end, _) in enumerate(sentences, start=1)
        )
        reviewed = (
            "\nYa se revisaron otras partes de este texto; elige una parte distinta.\n"
            if history
            else ""
        )
        prompt = _PROMPT.format(
            reviewed=reviewed,
            allowed=", ".join(str(index + 1) for index in sorted(candidates)),
            listing=listing,
        )
        model = settings.FALLBACK_MODEL or settings.ASSESSMENT_MODEL
        response = await asyncio.wait_for(
            assess._generate_with(model, prompt, False), SELECTOR_TIMEOUT
        )
        index = int(assess._parse_json(response.text or "")["inicio"]) - 1
    except Exception as error:  # noqa: BLE001 - cualquier fallo lleva a la elección al azar
        logger.warning("El selector de fragmentos no respondió: %s", error)
        return None

    store.record_usage("selector", 0, 0.0)

    return index if index in candidates else min(candidates, key=lambda known: abs(known - index))


def _state(text: str) -> dict[str, Any]:
    return store.get_cached(ENGINE, store.content_hash(text)) or {"history": [], "last": None}


def _spans(items: list[Any]) -> list[Span]:
    return [(int(start), int(end)) for start, end in items]


async def choose(text: str) -> Plan:
    """Elige el fragmento principal entre las partes que aún no se han revisado."""
    sentences = _sentences(text)
    history = _spans(_state(text)["history"])
    candidates = _main_candidates(text, sentences, history)

    if not candidates:  # ya se revisó todo: se empieza de nuevo
        history = []
        candidates = _main_candidates(text, sentences, history)

    if not candidates:  # texto sin oraciones reconocibles
        start = sentences[0][0] if sentences else 0
        return Plan((start, _cut(text, start, SAMPLE_WORDS)), "random", history)

    suggested = await _suggest(text, sentences, candidates, history)

    if suggested is not None:
        return Plan(candidates[suggested], "model", history)

    return Plan(random.choice(list(candidates.values())), "random", history)


def extras(text: str, plan: Plan) -> list[Span]:
    """Hasta dos trozos de unas 50 palabras de partes no revisadas, al azar."""
    sentences = _sentences(text)
    taken = [*plan.history, plan.main]
    found = []

    for index in range(len(sentences)):
        span = _window(
            text, sentences, index,
            minimum=EXTRA_MINIMUM, stop_at=EXTRA_MINIMUM, limit=EXTRA_LIMIT,
            cut_to=EXTRA_CUT, taken=taken,
        )

        if span:
            found.append(span)

    random.shuffle(found)
    chosen: list[Span] = []

    for span in found:
        if len(chosen) == EXTRA_SAMPLES:
            break

        if not _overlaps(span, chosen):
            chosen.append(span)

    return sorted(chosen)


def remember(text: str, plan: Plan, used: list[Span]) -> None:
    """Guarda qué se revisó: para no repetirlo y para armar el informe del último análisis."""
    store.put_cached(
        ENGINE,
        store.content_hash(text),
        {
            "history": [list(span) for span in [*plan.history, plan.main, *used]],
            "last": {"main": list(plan.main), "extras": [list(span) for span in used], "by": plan.by},
        },
    )


def last(text: str) -> dict[str, Any] | None:
    saved = _state(text)["last"]

    if not saved:
        return None

    return {"main": _spans([saved["main"]])[0], "extras": _spans(saved["extras"]), "by": saved["by"]}
