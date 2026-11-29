import type {
    Agreement,
    AnalysisResult,
    DetectorId,
    DetectorResult,
    DetectorStatus,
} from '@/lib/texttrace/types';

const TIMEOUT_MS = 60_000;

/** El servicio no está encendido o no tiene ningún detector configurado. */
export class EngineUnavailableError extends Error {}

type ServiceSentence = {
    text: string;
    ai_probability: number;
    a?: number | null;
    b?: number | null;
};

type ServiceDetector = {
    id: string;
    name: string;
    status: string;
    ai_score: number | null;
    label: string | null;
    detail: string | null;
    fallback?: boolean;
};

type ServiceResponse = {
    ai_score: number;
    sentences: ServiceSentence[];
    detectors?: ServiceDetector[];
    agreement?: string;
    mock?: boolean;
    mixed?: boolean;
    sampled?: boolean;
};

const DETECTOR_IDS: DetectorId[] = ['a', 'b'];
const STATUSES: DetectorStatus[] = ['ok', 'error', 'skipped', 'budget'];
const AGREEMENTS: Agreement[] = ['agree', 'partial', 'disagree', 'single'];

function isScore(value: unknown): value is number {
    return typeof value === 'number' && value >= 0 && value <= 100;
}

function optionalScore(value: unknown): number | null {
    return isScore(value) ? value : null;
}

function parseDetectors(detectors: unknown): DetectorResult[] {
    if (!Array.isArray(detectors)) {
        return [];
    }

    return (detectors as Partial<ServiceDetector>[]).flatMap((detector) => {
        const id = DETECTOR_IDS.find((known) => known === detector?.id);
        const status = STATUSES.find((known) => known === detector?.status);

        if (!id || !status || typeof detector.name !== 'string') {
            return [];
        }

        return [
            {
                id,
                status,
                name: detector.name,
                aiScore: optionalScore(detector.ai_score),
                label:
                    typeof detector.label === 'string' ? detector.label : null,
                detail:
                    typeof detector.detail === 'string'
                        ? detector.detail
                        : null,
                fallback: detector.fallback === true,
            },
        ];
    });
}

function parseResponse(body: unknown): AnalysisResult {
    const response = body as Partial<ServiceResponse> | null;

    if (
        !isScore(response?.ai_score) ||
        !Array.isArray(response.sentences) ||
        !response.sentences.every(
            (sentence) =>
                typeof sentence?.text === 'string' &&
                isScore(sentence.ai_probability),
        )
    ) {
        throw new Error('El servicio devolvió una respuesta no válida.');
    }

    return {
        aiScore: response.ai_score,
        sentences: response.sentences.map((sentence) => ({
            text: sentence.text,
            aiProbability: sentence.ai_probability,
            a: optionalScore(sentence.a),
            b: optionalScore(sentence.b),
        })),
        detectors: parseDetectors(response.detectors),
        agreement:
            AGREEMENTS.find((known) => known === response.agreement) ??
            'single',
        mock: response.mock === true,
        mixed: response.mixed === true,
        sampled: response.sampled === true,
    };
}

/** El servicio explica los errores en el campo "detail". */
async function readDetail(response: Response): Promise<string | null> {
    try {
        const body = (await response.json()) as { detail?: unknown };

        return typeof body.detail === 'string' ? body.detail : null;
    } catch {
        return null;
    }
}

export async function analyzeText(
    text: string,
    signal: AbortSignal,
): Promise<AnalysisResult> {
    const baseUrl = import.meta.env.VITE_FASTAPI_URL;

    if (!baseUrl) {
        throw new EngineUnavailableError();
    }

    let response: Response;

    try {
        response = await fetch(`${baseUrl}/analyze/text`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text }),
            signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
        });
    } catch (error) {
        if (signal.aborted) {
            throw error;
        }

        if (error instanceof DOMException && error.name === 'TimeoutError') {
            throw new Error('El análisis tardó demasiado. Inténtalo de nuevo.');
        }

        throw new EngineUnavailableError();
    }

    if (response.status === 404 || response.status === 501) {
        throw new EngineUnavailableError();
    }

    if (!response.ok) {
        throw new Error(
            (await readDetail(response)) ??
                `El servicio de análisis respondió con el error ${response.status}.`,
        );
    }

    return parseResponse(await response.json());
}
