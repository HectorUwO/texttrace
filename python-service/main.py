import hmac
import logging

import uvicorn
from fastapi import FastAPI, File, Header, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

import assess
import engines
import report
import settings
import store
import transcribe

logger = logging.getLogger("texttrace")

app = FastAPI(
    title="TextTrace",
    version="1.0.0",
    # Sin documentación pública: no se describe cómo funciona el servicio.
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
    expose_headers=["X-Report-Folio"],
)


class TextAnalysisRequest(BaseModel):
    text: str = Field(min_length=100, max_length=300000)


class DetectorSummary(BaseModel):
    name: str = Field(max_length=40)
    ai_score: float | None = Field(default=None, ge=0, le=100)
    label: str | None = Field(default=None, max_length=40)


class AnalysisSummary(BaseModel):
    ai_score: float | None = Field(default=None, ge=0, le=100)
    agreement: str | None = Field(default=None, max_length=20)
    detectors: list[DetectorSummary] = Field(default_factory=list, max_length=4)
    mixed: bool = False
    sampled: bool = False


class ReportSource(BaseModel):
    file_name: str = Field(max_length=255)
    kind: str | None = Field(default=None, max_length=10)
    detail: str | None = Field(default=None, max_length=120)


class ReportRequest(BaseModel):
    text: str = Field(min_length=100, max_length=300000)
    source: ReportSource | None = None


class AssessmentRequest(BaseModel):
    text: str = Field(min_length=100, max_length=300000)
    analysis: AnalysisSummary | None = None


def _require_admin(key: str | None) -> None:
    """El consumo y el saldo nombran a los proveedores: solo con la clave."""
    if not key or not hmac.compare_digest(key, settings.ADMIN_KEY):
        raise HTTPException(status_code=404, detail="Not Found")


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "mock": settings.MOCK,
        "engines": {
            "detectors": 2
            if settings.MOCK
            else int(bool(settings.GPTZERO_API_KEY)) + int(bool(settings.PANGRAM_API_KEY)),
            "transcription": not settings.MOCK and settings.transcription_ready(),
            "assessment": not settings.MOCK and settings.transcription_ready(),
        },
    }


@app.get("/usage")
def usage(x_admin_key: str | None = Header(default=None)) -> dict[str, object]:
    """Consumo registrado por este servicio y los topes configurados."""
    _require_admin(x_admin_key)

    return {
        "totals": store.usage_totals(),
        "budgets": {
            "gptzero_words": settings.GPTZERO_BUDGET_WORDS,
            "pangram_usd": settings.PANGRAM_BUDGET_USD,
            "transcription_images": settings.TRANSCRIPTION_BUDGET_IMAGES,
            "assessment_calls": settings.ASSESSMENT_BUDGET_CALLS,
        },
    }


@app.get("/balance")
async def balance(x_admin_key: str | None = Header(default=None)) -> dict[str, object]:
    """Saldo que reporta cada proveedor. No gasta crédito."""
    _require_admin(x_admin_key)

    return await engines.balances()


@app.post("/analyze/text")
async def analyze_text(request: TextAnalysisRequest) -> dict[str, object]:
    """
    Respuesta:
    {
      "ai_score": 0-100,
      "agreement": "agree" | "partial" | "disagree" | "single",
      "mock": bool,
      "detectors": [{"id", "name", "status", "ai_score", "label", "detail", "cached"}],
      "sentences": [{"text", "ai_probability", "a", "b"}]
    }
    Cada "text" es un fragmento literal del texto recibido.
    """
    if engines.count_words(request.text) < 50:
        raise HTTPException(status_code=422, detail="Se necesitan al menos 50 palabras para analizar.")

    try:
        result = await engines.analyze(request.text)
    except engines.NoDetectorAvailable:
        raise HTTPException(
            status_code=501,
            detail="No hay ningún detector configurado en el servicio.",
        ) from None

    if "ai_score" not in result:
        details = " ".join(
            detector["detail"] for detector in result["detectors"] if detector["detail"]
        )
        raise HTTPException(status_code=503, detail=details or "Ningún detector respondió.")

    # Los detalles de la muestra no salen del servicio: solo se avisa que la hubo.
    result = dict(result)
    result["sampled"] = result.pop("sample", None) is not None

    return result


@app.post("/assess/text")
async def assess_text(request: AssessmentRequest) -> dict[str, object]:
    """Descripción del texto, lectura de los resultados e indicios de plagio."""
    analysis = request.analysis.model_dump() if request.analysis else None

    try:
        return await assess.assess(request.text, analysis)
    except assess.AssessmentUnavailable:
        raise HTTPException(
            status_code=503,
            detail="La evaluación con IA no está disponible.",
        ) from None
    except Exception:  # noqa: BLE001 - la evaluación es un complemento
        logger.exception("Falló la evaluación con Gemini")
        raise HTTPException(
            status_code=502,
            detail="No se pudo generar la evaluación.",
        ) from None


@app.post("/report/pdf")
def report_pdf(request: ReportRequest) -> Response:
    """
    Informe firmado en PDF de un texto ya analizado. Se arma con los resultados
    que guardó este servicio, no con datos enviados por el navegador.
    """
    source = request.source.model_dump() if request.source else None

    try:
        pdf, folio = report.build(request.text, source)
    except report.ReportUnavailable:
        raise HTTPException(
            status_code=409,
            detail="Analiza el texto antes de pedir su informe.",
        ) from None

    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="texttrace-informe-{folio}.pdf"',
            "X-Report-Folio": folio,
        },
    )


@app.get("/report/verify/{folio}")
def report_verify(folio: str) -> dict[str, object]:
    """Comprueba la firma de un informe emitido por este servicio."""
    result = report.verify(folio.strip().upper())

    if result is None:
        raise HTTPException(status_code=404, detail="Este servicio no emitió ese folio.")

    return result


@app.post("/transcribe/image")
async def transcribe_image(file: UploadFile = File(...)) -> dict[str, object]:
    if file.content_type not in transcribe.ACCEPTED_TYPES:
        raise HTTPException(status_code=415, detail="Usa una imagen PNG, JPG o WEBP.")

    data = await file.read(transcribe.MAX_BYTES + 1)

    if len(data) > transcribe.MAX_BYTES:
        raise HTTPException(status_code=413, detail="La imagen pesa más de 10 MB.")

    try:
        return await transcribe.transcribe_image(data, file.content_type)
    except transcribe.TranscriptionUnavailable:
        raise HTTPException(
            status_code=503,
            detail="La transcripción con IA no está disponible.",
        ) from None
    except Exception:  # noqa: BLE001 - la página recurre al OCR local
        logger.exception("Falló la transcripción con Gemini")
        raise HTTPException(
            status_code=502,
            detail="El servicio de transcripción no respondió.",
        ) from None


if __name__ == "__main__":
    uvicorn.run("main:app", host="127.0.0.1", port=8766, reload=True)
