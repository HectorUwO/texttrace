import type {
    AnalysisResult,
    Assessment,
    PlagiarismLevel,
} from '@/lib/texttrace/types';

const TIMEOUT_MS = 90_000;
const LEVELS: PlagiarismLevel[] = ['none', 'possible', 'likely'];

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
    typeof value === 'object' && value !== null;

const text = (value: unknown): string =>
    typeof value === 'string' ? value : '';

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** Solo se enlazan direcciones web normales. */
function isWebUrl(value: string): boolean {
    return value.startsWith('https://') || value.startsWith('http://');
}

function parseAssessment(body: unknown): Assessment {
    if (!isObject(body) || !text(body.description)) {
        throw new Error('La evaluación llegó incompleta.');
    }

    const plagiarism = isObject(body.plagiarism) ? body.plagiarism : {};

    return {
        description: text(body.description),
        traits: list(body.traits).map(text).filter(Boolean),
        reading: text(body.reading),
        plagiarism: {
            level: LEVELS.find((level) => level === plagiarism.level) ?? 'none',
            explanation: text(plagiarism.explanation),
            matches: list(plagiarism.matches)
                .filter(isObject)
                .map((match) => ({
                    source: text(match.source),
                    fragment: text(match.fragment),
                }))
                .filter((match) => match.source),
        },
        sources: list(body.sources)
            .filter(isObject)
            .map((source) => ({
                title: text(source.title),
                url: text(source.url),
            }))
            .filter((source) => isWebUrl(source.url)),
        searches: list(body.searches).map(text).filter(Boolean),
    };
}

/**
 * Pide al servicio la evaluación en palabras del texto: descripción, lectura
 * de los resultados e indicios de plagio. Es un complemento: si falla, el
 * resultado de los detectores sigue siendo válido.
 */
export async function assessText(
    content: string,
    result: AnalysisResult,
    signal: AbortSignal,
): Promise<Assessment> {
    const baseUrl = import.meta.env.VITE_FASTAPI_URL;

    if (!baseUrl) {
        throw new Error('El servicio no está configurado.');
    }

    const response = await fetch(`${baseUrl}/assess/text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            text: content,
            analysis: {
                ai_score: result.aiScore,
                agreement: result.agreement,
                mixed: result.mixed,
                sampled: result.sampled,
                detectors: result.detectors.map((detector) => ({
                    name: detector.name,
                    ai_score: detector.aiScore,
                    label: detector.label,
                })),
            },
        }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });

    if (!response.ok) {
        throw new Error(
            `El servicio respondió con el error ${response.status}.`,
        );
    }

    return parseAssessment(await response.json());
}
