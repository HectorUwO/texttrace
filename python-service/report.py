"""Informe en PDF del análisis, con encabezado, pie y firma de TextTrace.

El informe se arma solo con datos que produjo este servicio (las respuestas
guardadas de los detectores y la evaluación). Lo que se firma queda guardado
con su folio, de modo que después se puede comprobar que un informe no fue
alterado.
"""

import hashlib
import hmac
import io
import json
import secrets
from datetime import datetime
from typing import Any
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    BaseDocTemplate,
    Flowable,
    Frame,
    KeepTogether,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

import engines
import settings
import store

INK = colors.HexColor("#0e1f1c")
MUTED = colors.HexColor("#5b6b68")
LINE = colors.HexColor("#d9e0dc")
PAPER = colors.HexColor("#f3f6f2")
HUMAN = colors.HexColor("#0b8f7f")
DOUBT = colors.HexColor("#c98f00")
AI = colors.HexColor("#f26a1b")

LEVEL_COLORS = {"low": HUMAN, "medium": DOUBT, "high": AI}
LEVEL_LABELS = {"low": "Sin señales", "medium": "Dudosa", "high": "Probable IA"}

VERDICTS = {
    "high": (
        "Probablemente generado por IA",
        "Gran parte del texto muestra patrones propios de un modelo de lenguaje.",
    ),
    "medium": (
        "Resultado incierto",
        "Hay señales mezcladas. Conviene revisar las frases marcadas antes de sacar conclusiones.",
    ),
    "low": (
        "Probablemente escrito por una persona",
        "Se encontraron pocas señales de generación automática.",
    ),
}
CONTRADICTION = (
    "Los detectores no coinciden",
    "Uno ve un texto de IA y el otro uno escrito por una persona. El resultado no es concluyente.",
)
MIXED = (
    "Contenido mezclado",
    "Una parte del texto muestra indicios de IA y otra no: puede combinar partes escritas por una persona y partes generadas.",
)
AGREEMENT_NOTES = {
    "agree": "Los dos detectores coinciden.",
    "partial": "Los detectores coinciden solo en parte.",
    "disagree": "Los detectores se contradicen: posible contenido humanizado o mezclado.",
    "single": "Solo respondió un detector.",
}
PLAGIARISM_TITLES = {
    "none": "No se encontraron coincidencias",
    "possible": "Posible coincidencia con una fuente",
    "likely": "Coincide con una fuente publicada",
}
KINDS = {
    "txt": "Archivo de texto",
    "docx": "Documento de Word",
    "pptx": "Presentación de PowerPoint",
    "pdf": "Documento PDF",
    "image": "Imagen",
}

EXCERPT_CHARACTERS = 700
MAX_FLAGGED = 6
PAGE_WIDTH, PAGE_HEIGHT = LETTER
MARGIN = 20 * mm
# Todo el contenido, el encabezado y el pie comparten los mismos dos bordes.
CONTENT = PAGE_WIDTH - 2 * MARGIN
LABEL_COLUMN = 38 * mm

TITLE = ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=21, leading=25, textColor=INK)
SUBTITLE = ParagraphStyle("subtitle", fontName="Helvetica", fontSize=10, leading=14, textColor=MUTED)
HEADING = ParagraphStyle(
    "heading", fontName="Helvetica-Bold", fontSize=12.5, leading=16, textColor=HUMAN,
    spaceBefore=16, spaceAfter=7, keepWithNext=1,
)
BODY = ParagraphStyle("body", fontName="Helvetica", fontSize=10, leading=14.5, textColor=INK, alignment=TA_LEFT)
SMALL = ParagraphStyle("small", fontName="Helvetica", fontSize=8.5, leading=12, textColor=MUTED)
LABEL = ParagraphStyle("label", fontName="Helvetica-Bold", fontSize=9, leading=13, textColor=MUTED)
QUOTE = ParagraphStyle(
    "quote", fontName="Helvetica-Oblique", fontSize=10, leading=15, textColor=INK,
    leftIndent=12, rightIndent=12, borderPadding=0,
)
SCORE_NOTE = ParagraphStyle("score-note", parent=SMALL, alignment=TA_CENTER)
PERCENT = ParagraphStyle("percent", parent=BODY, fontName="Helvetica-Bold", alignment=TA_RIGHT)
CLASS = ParagraphStyle("class", parent=SMALL, alignment=TA_RIGHT)
BULLET = ParagraphStyle("bullet", parent=BODY, leftIndent=12, bulletIndent=2, spaceBefore=2)


class ReportUnavailable(Exception):
    """El texto todavía no se ha analizado en este servicio."""


def _clean(value: Any) -> str:
    """Texto seguro para las fuentes estándar del PDF y para el marcado."""
    text = str(value or "").replace(" ", " ").replace("\r", "")

    return escape(text.encode("cp1252", "replace").decode("cp1252"))


def _shorten(text: str, limit: int) -> str:
    text = " ".join(text.split())

    if len(text) <= limit:
        return text

    return text[:limit].rsplit(" ", 1)[0].rstrip(",;:") + " […]"


class _Bar(Flowable):
    """Barra de 0 a 100 con el color de su nivel."""

    def __init__(self, score: float, width: float, height: float = 3.2 * mm) -> None:
        super().__init__()
        self.score, self.width, self.height = score, width, height

    def wrap(self, *_: Any) -> tuple[float, float]:
        return self.width, self.height

    def draw(self) -> None:
        radius = self.height / 2
        self.canv.setFillColor(LINE)
        self.canv.roundRect(0, 0, self.width, self.height, radius, stroke=0, fill=1)
        filled = max(self.height, self.width * self.score / 100)
        self.canv.setFillColor(LEVEL_COLORS[engines.level_for(self.score)])
        self.canv.roundRect(0, 0, filled, self.height, radius, stroke=0, fill=1)


def _canvas_factory(folio: str, signature: str, issued: str) -> type[canvas.Canvas]:
    class ReportCanvas(canvas.Canvas):
        """Dibuja el encabezado y el pie al final, cuando ya se sabe el total de páginas."""

        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, **kwargs)
            self._pages: list[dict[str, Any]] = []

        def showPage(self) -> None:  # noqa: N802 - nombre de reportlab
            self._pages.append(dict(self.__dict__))
            self._startPage()

        def save(self) -> None:
            total = len(self._pages)

            for state in self._pages:
                self.__dict__.update(state)
                self._chrome(total)
                super().showPage()

            super().save()

        def _chrome(self, total: int) -> None:
            top = PAGE_HEIGHT - 15 * mm

            # Encabezado: el logotipo de tres renglones y el nombre.
            self.setFillColor(HUMAN)
            for index, (width, alpha) in enumerate(((9, 0.45), (6.5, 1), (4.5, 0.45))):
                self.setFillAlpha(alpha)
                self.roundRect(MARGIN, top - index * 2.2 * mm, width * mm, 1.3 * mm, 0.6 * mm, stroke=0, fill=1)
            self.setFillAlpha(1)
            self.circle(MARGIN + 8.2 * mm, top - 4.1 * mm, 1.3 * mm, stroke=0, fill=1)

            self.setFillColor(INK)
            self.setFont("Helvetica-Bold", 14)
            self.drawString(MARGIN + 12.5 * mm, top - 3.6 * mm, "TextTrace")
            self.setFillColor(MUTED)
            self.setFont("Helvetica", 8.5)
            self.drawRightString(PAGE_WIDTH - MARGIN, top - 1.2 * mm, "Informe de análisis de texto")
            self.drawRightString(PAGE_WIDTH - MARGIN, top - 5 * mm, f"Emitido el {issued}")

            self.setStrokeColor(LINE)
            self.setLineWidth(0.7)
            self.line(MARGIN, top - 9 * mm, PAGE_WIDTH - MARGIN, top - 9 * mm)

            # Pie en espejo del encabezado: firma a la izquierda, página a la
            # derecha y el aviso centrado debajo.
            base = 12 * mm
            right = PAGE_WIDTH - MARGIN
            self.line(MARGIN, base + 9 * mm, right, base + 9 * mm)
            self.setFillColor(INK)
            self.setFont("Helvetica-Bold", 8)
            self.drawString(MARGIN, base + 5 * mm, "Firmado por TextTrace")
            self.drawRightString(right, base + 5 * mm, f"Página {self._pageNumber} de {total}")
            self.setFillColor(MUTED)
            self.setFont("Courier", 7)
            self.drawString(MARGIN, base + 1.6 * mm, f"Firma {signature[:32]}…")
            self.setFont("Helvetica", 8)
            self.drawRightString(right, base + 1.6 * mm, f"Folio {folio}")
            self.setFont("Helvetica", 7)
            self.drawCentredString(
                PAGE_WIDTH / 2,
                base - 2.6 * mm,
                "Estimación automática. No demuestra por sí sola quién escribió el texto.",
            )

    return ReportCanvas


def _key_value_table(rows: list[tuple[str, str]]) -> Table:
    table = Table(
        [[Paragraph(_clean(label), LABEL), Paragraph(value, BODY)] for label, value in rows],
        colWidths=[LABEL_COLUMN, CONTENT - LABEL_COLUMN],
        hAlign="LEFT",
    )
    table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LINEABOVE", (0, 0), (-1, 0), 0.5, LINE),
                ("LINEBELOW", (0, 0), (-1, -1), 0.5, LINE),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
            ]
        )
    )

    return table


def _result_block(analysis: dict[str, Any]) -> list[Flowable]:
    score = analysis["ai_score"]
    level = engines.level_for(score)
    disagree = analysis["agreement"] == "disagree"
    title, description = VERDICTS[level]
    if disagree:
        description = "Los detectores no coinciden: probablemente sea contenido humanizado (texto de IA reescrito para parecer humano) o contenido mezclado. El resultado da más peso al Detector B, que en las pruebas resistió mejor los textos reescritos."
    color = LEVEL_COLORS[level]

    if analysis.get("mixed"):
        title, description = MIXED
        color = MUTED

    big = ParagraphStyle(
        "big", fontName="Helvetica-Bold", fontSize=34, leading=36, textColor=color, alignment=TA_CENTER
    )
    verdict = ParagraphStyle("verdict", fontName="Helvetica-Bold", fontSize=14, leading=18, textColor=INK)
    score_column = 52 * mm

    # La cifra va en una sola línea y centrada en su columna; una línea
    # vertical la separa del veredicto.
    summary = Table(
        [
            [
                [Paragraph(f"{round(score)} %", big), Paragraph("indicios de IA", SCORE_NOTE)],
                [Paragraph(_clean(title), verdict), Spacer(1, 3), Paragraph(_clean(description), BODY)],
            ]
        ],
        colWidths=[score_column, CONTENT - score_column],
        hAlign="LEFT",
    )
    summary.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PAPER),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LINEAFTER", (0, 0), (0, 0), 0.7, LINE),
                ("LEFTPADDING", (0, 0), (-1, -1), 14),
                ("RIGHTPADDING", (0, 0), (-1, -1), 14),
                ("TOPPADDING", (0, 0), (-1, -1), 14),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 14),
                ("ROUNDEDCORNERS", [8, 8, 8, 8]),
            ]
        )
    )

    # Mismas columnas que las tablas de datos: etiqueta, barra, cifra y clase.
    percent_column, class_column = 18 * mm, 26 * mm
    bar_column = CONTENT - LABEL_COLUMN - percent_column - class_column

    rows = []

    for detector in analysis["detectors"]:
        if detector["ai_score"] is None:
            rows.append(
                [
                    Paragraph(_clean(detector["name"]), LABEL),
                    Paragraph(_clean(detector["detail"] or "Sin resultado."), SMALL),
                    "",
                    "",
                ]
            )
        else:
            rows.append(
                [
                    Paragraph(_clean(detector["name"]), LABEL),
                    _Bar(detector["ai_score"], bar_column - 6 * mm),
                    Paragraph(f"{round(detector['ai_score'])} %", PERCENT),
                    Paragraph(_clean(detector["label"] or ""), CLASS),
                ]
            )

    detectors = Table(
        rows,
        colWidths=[LABEL_COLUMN, bar_column, percent_column, class_column],
        hAlign="LEFT",
    )
    detectors.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LINEBELOW", (0, 0), (-1, -1), 0.5, LINE),
            ]
        )
    )

    return [
        summary,
        Spacer(1, 8),
        detectors,
        Spacer(1, 4),
        Paragraph(_clean(AGREEMENT_NOTES.get(analysis["agreement"], "")), SMALL),
    ]


def _sentences_block(analysis: dict[str, Any]) -> list[Flowable]:
    sentences = analysis["sentences"]
    counts = {level: 0 for level in ("high", "medium", "low")}

    for sentence in sentences:
        counts[engines.level_for(sentence["ai_probability"])] += 1

    total = len(sentences)
    summary = "; ".join(
        f"{LEVEL_LABELS[level]}, {counts[level]} de {total}" for level in ("high", "medium", "low")
    )
    flagged = sorted(
        (item for item in sentences if engines.level_for(item["ai_probability"]) != "low"),
        key=lambda item: item["ai_probability"],
        reverse=True,
    )
    shown = flagged[:MAX_FLAGGED]
    # El aviso va antes de la lista para que nunca quede solo en otra página.
    note = (
        f" Se muestran las {MAX_FLAGGED} con mayor puntuación de {len(flagged)} marcadas."
        if len(flagged) > MAX_FLAGGED
        else ""
    )
    blocks: list[Flowable] = [Paragraph(_clean(f"Frases por nivel: {summary}.{note}"), BODY)]

    if shown:
        # Cifra en una columna fija y frase en otra, para que todas las
        # frases empiecen en la misma vertical.
        rows = []

        for sentence in shown:
            level = engines.level_for(sentence["ai_probability"])
            color = LEVEL_COLORS[level].hexval().replace("0x", "#")
            rows.append(
                [
                    Paragraph(
                        f'<font color="{color}"><b>{round(sentence["ai_probability"])} %</b></font>',
                        BODY,
                    ),
                    Paragraph(_clean(_shorten(sentence["text"], 260)), BODY),
                ]
            )

        table = Table(rows, colWidths=[16 * mm, CONTENT - 16 * mm], hAlign="LEFT")
        table.setStyle(
            TableStyle(
                [
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ("LINEBELOW", (0, 0), (-1, -1), 0.5, LINE),
                ]
            )
        )
        blocks += [Spacer(1, 5), table]

    return blocks


def _assessment_block(assessment: dict[str, Any]) -> list[Flowable]:
    blocks: list[Flowable] = [
        Paragraph("<b>De qué trata</b>", BODY),
        Paragraph(_clean(assessment.get("description")), BODY),
    ]

    if assessment.get("reading"):
        blocks += [
            Spacer(1, 7),
            Paragraph("<b>Cómo leer el resultado</b>", BODY),
            Paragraph(_clean(assessment["reading"]), BODY),
        ]

    if assessment.get("traits"):
        blocks += [Spacer(1, 7), Paragraph("<b>Rasgos de la escritura</b>", BODY)]
        blocks += [
            Paragraph(_clean(trait), BULLET, bulletText="•") for trait in assessment["traits"]
        ]

    blocks.append(
        Paragraph("Texto redactado por un modelo de IA. Puede equivocarse.", SMALL)
    )

    return blocks


def _plagiarism_block(assessment: dict[str, Any]) -> list[Flowable]:
    plagiarism = assessment.get("plagiarism") or {}
    level = plagiarism.get("level", "none")
    color = {"none": HUMAN, "possible": DOUBT, "likely": AI}.get(level, HUMAN)
    title = ParagraphStyle("plagiarism", parent=BODY, fontName="Helvetica-Bold", textColor=color)
    lead: list[Flowable] = [Paragraph(_clean(PLAGIARISM_TITLES.get(level, "")), title)]

    if plagiarism.get("explanation"):
        lead.append(Paragraph(_clean(plagiarism["explanation"]), BODY))

    blocks: list[Flowable] = [KeepTogether(lead)]

    for match in plagiarism.get("matches") or []:
        # La fuente y su fragmento no se separan entre páginas.
        pair: list[Flowable] = [
            Spacer(1, 6),
            Paragraph(f"<b>{_clean(match.get('source'))}</b>", BODY),
        ]

        if match.get("fragment"):
            pair.append(Paragraph(f"«{_clean(_shorten(match['fragment'], 260))}»", QUOTE))

        blocks.append(KeepTogether(pair))

    searches = assessment.get("searches") or []

    if searches:
        blocks.append(Spacer(1, 6))
        blocks.append(
            Paragraph(
                _clean(f"Búsquedas en la web ({len(searches)}): " + "; ".join(searches)),
                SMALL,
            )
        )
    else:
        blocks.append(
            Paragraph("No se pudo buscar en la web: la revisión se basa en lo que el modelo reconoce.", SMALL)
        )

    sources = [source.get("title") for source in assessment.get("sources") or [] if source.get("title")]

    if sources:
        blocks.append(Paragraph(_clean("Páginas encontradas: " + ", ".join(sources) + "."), SMALL))

    blocks.append(
        Paragraph(
            "No sustituye a un servicio antiplagio. Que no haya coincidencias no garantiza que el texto sea original.",
            SMALL,
        )
    )

    return blocks


def _sign(payload: str) -> str:
    return hmac.new(
        settings.REPORT_SIGNING_KEY.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256
    ).hexdigest()


def build(text: str, source: dict[str, Any] | None) -> tuple[bytes, str]:
    """Devuelve el PDF y su folio. Falla si el texto no se ha analizado aquí."""
    analysis = engines.cached_analysis(text)

    if analysis is None:
        raise ReportUnavailable

    sample = analysis.get("sample")
    summary = {
        "ai_score": analysis["ai_score"],
        "agreement": analysis["agreement"],
        "detectors": [
            {"name": item["name"], "ai_score": item["ai_score"], "label": item["label"]}
            for item in analysis["detectors"]
        ],
        "mixed": analysis.get("mixed", False),
        "sampled": sample is not None,
    }

    # Import tardío: assess depende del cliente de Google, que no hace falta aquí.
    import assess

    assessment = assess.cached_assessment(text, summary)
    now = datetime.now().astimezone()
    issued = now.strftime("%d/%m/%Y a las %H:%M")
    folio = "TT-" + secrets.token_hex(5).upper()
    text_hash = store.content_hash(text)
    file_name = (source or {}).get("file_name")

    payload = json.dumps(
        {
            "folio": folio,
            "issued_at": now.isoformat(timespec="seconds"),
            "text_sha256": text_hash,
            "document": file_name,
            **summary,
        },
        ensure_ascii=False,
        sort_keys=True,
    )
    signature = _sign(payload)
    store.save_report(folio, payload, signature)

    characters = len(text)
    document_rows = [
        ("Origen", _clean(file_name) if file_name else "Texto escrito o pegado en la página"),
    ]

    if file_name:
        kind = KINDS.get(str((source or {}).get("kind")), "Archivo")
        detail = (source or {}).get("detail")
        document_rows.append(
            ("Tipo", _clean(f"{kind} ({detail})" if detail and detail != kind else kind))
        )

    document_rows += [
        (
            "Extensión",
            f"{analysis['words']:,} palabras y {characters:,} caracteres".replace(",", " "),
        ),
        ("Analizado", _clean(issued)),
        ("Huella del texto", f'<font face="Courier" size="8">SHA-256 {text_hash}</font>'),
    ]

    if sample:
        document_rows.append(("Alcance", "En textos largos, el resultado se basa en una muestra del texto."))

    excerpt = _shorten(text, EXCERPT_CHARACTERS)
    excerpt_note = (
        f"Se muestra el inicio del texto ({min(characters, EXCERPT_CHARACTERS):,} de {characters:,} caracteres). "
        "La huella identifica el texto completo."
    ).replace(",", " ") if characters > EXCERPT_CHARACTERS else "Texto completo."

    story: list[Flowable] = [
        Paragraph("Informe de análisis", TITLE),
        Spacer(1, 3),
        Paragraph(_clean(f"Emitido el {issued}. Folio {folio}."), SUBTITLE),
        Paragraph("Documento", HEADING),
        _key_value_table(document_rows),
        Paragraph("Resultado", HEADING),
        KeepTogether(_result_block(analysis)),
        Paragraph("Frases marcadas", HEADING),
        *_sentences_block(analysis),
        Paragraph("Extracto del texto", HEADING),
        Paragraph(_clean(excerpt), QUOTE),
        Spacer(1, 4),
        Paragraph(_clean(excerpt_note), SMALL),
    ]

    if assessment:
        story += [
            Paragraph("Evaluación del texto", HEADING),
            *_assessment_block(assessment),
            Paragraph("Indicios de plagio", HEADING),
            *_plagiarism_block(assessment),
        ]

    story += [
        KeepTogether(
            [
                Paragraph("Firma y verificación", HEADING),
                Paragraph(
                    "TextTrace firma este informe con una clave que solo conoce el servicio que lo emitió. "
                    "La firma cubre el folio, la fecha, la huella del texto y las puntuaciones de los detectores: "
                    "si alguno de esos datos se cambia, la firma deja de coincidir.",
                    BODY,
                ),
                Spacer(1, 6),
                _key_value_table(
                    [
                        ("Folio", _clean(folio)),
                        ("Firma", f'<font face="Courier" size="8">HMAC-SHA256 {signature}</font>'),
                        (
                            "Cómo comprobarlo",
                            _clean(f"Consulta /report/verify/{folio} en el servicio de TextTrace que emitió el informe."),
                        ),
                    ]
                ),
            ]
        )
    ]

    buffer = io.BytesIO()
    document = BaseDocTemplate(
        buffer,
        pagesize=LETTER,
        title=f"Informe de TextTrace {folio}",
        author="TextTrace",
        subject="Análisis de texto",
    )
    top, bottom = 31 * mm, 27 * mm
    # Marco sin relleno: el texto empieza justo en el borde del encabezado.
    document.addPageTemplates(
        PageTemplate(
            id="informe",
            frames=[
                Frame(
                    MARGIN,
                    bottom,
                    CONTENT,
                    PAGE_HEIGHT - top - bottom,
                    leftPadding=0,
                    rightPadding=0,
                    topPadding=0,
                    bottomPadding=0,
                )
            ],
        )
    )
    document.build(story, canvasmaker=_canvas_factory(folio, signature, issued))

    return buffer.getvalue(), folio


def verify(folio: str) -> dict[str, Any] | None:
    """Comprueba que lo guardado para un folio sigue coincidiendo con su firma."""
    stored = store.get_report(folio)

    if stored is None:
        return None

    payload, signature = stored

    return {
        "valid": hmac.compare_digest(_sign(payload), signature),
        "signature": signature,
        "signed": json.loads(payload),
    }
