import type {
    Agreement,
    AnalysisResult,
    SentenceResult,
} from '@/lib/texttrace/types';

export type Level = 'low' | 'medium' | 'high';

export function levelFor(score: number): Level {
    if (score >= 60) {
        return 'high';
    }

    return score > 35 ? 'medium' : 'low';
}

export type Verdict = { title: string; description: string };

export const VERDICTS: Record<Level, Verdict> = {
    high: {
        title: 'Probablemente generado por IA',
        description:
            'Gran parte del texto muestra patrones propios de un modelo de lenguaje.',
    },
    medium: {
        title: 'Resultado incierto',
        description:
            'Hay señales mezcladas. Revisa las frases marcadas antes de sacar conclusiones.',
    },
    low: {
        title: 'Probablemente escrito por una persona',
        description: 'Se encontraron pocas señales de generación automática.',
    },
};

/** El Detector B pesa el doble: en las pruebas resistió mejor los textos reescritos. */
export function combinedScore(a: number, b: number): number {
    return (a + 2 * b) / 3;
}

/** La misma regla que aplica el servicio a las dos puntuaciones. */
export function agreementFor(first: number, second: number): Agreement {
    const levels = new Set([levelFor(first), levelFor(second)]);

    if (levels.size === 1) {
        return 'agree';
    }

    return levels.has('low') && levels.has('high') ? 'disagree' : 'partial';
}

/** El veredicto sigue la puntuación combinada; si los detectores se contradicen, lo avisa. */
const MIXED: Verdict = {
    title: 'Contenido mezclado',
    description:
        'Una parte del texto muestra indicios de IA y otra no: puede combinar partes escritas por una persona y partes generadas.',
};

export const SAMPLE_NOTE =
    'En textos largos, el resultado se basa en una muestra del texto.';

export function verdictFor(
    score: number,
    agreement: Agreement,
    mixed = false,
): Verdict {
    if (mixed) {
        return MIXED;
    }

    const verdict = VERDICTS[levelFor(score)];

    if (agreement !== 'disagree') {
        return verdict;
    }

    return {
        title: verdict.title,
        description:
            'Los detectores no coinciden: probablemente sea contenido humanizado (texto de IA reescrito para parecer humano) o contenido mezclado. El resultado da más peso al Detector B, que en las pruebas resistió mejor los textos reescritos.',
    };
}

export const AGREEMENT_NOTES: Record<Agreement, string> = {
    agree: 'Los dos detectores coinciden.',
    partial: 'Los detectores coinciden solo en parte.',
    disagree:
        'Los detectores se contradicen: posible contenido humanizado o mezclado.',
    single: 'Solo respondió un detector.',
};

export type Segment = { text: string; sentence: SentenceResult | null };

/** Divide el texto original en tramos sin perder saltos de línea. */
export function segmentText(
    text: string,
    sentences: AnalysisResult['sentences'],
): Segment[] {
    const segments: Segment[] = [];
    let cursor = 0;

    for (const sentence of sentences) {
        const start = text.indexOf(sentence.text, cursor);

        if (start === -1 || !sentence.text) {
            continue;
        }

        if (start > cursor) {
            segments.push({
                text: text.slice(cursor, start),
                sentence: null,
            });
        }

        segments.push({ text: sentence.text, sentence });
        cursor = start + sentence.text.length;
    }

    if (cursor < text.length) {
        segments.push({ text: text.slice(cursor), sentence: null });
    }

    return segments;
}

export function buildReport(
    result: AnalysisResult,
    isExample: boolean,
): string {
    const flagged = result.sentences.filter(
        (sentence) => levelFor(sentence.aiProbability) !== 'low',
    );

    return [
        isExample ? 'EJEMPLO CON DATOS FICTICIOS' : null,
        result.mock
            ? 'RESPUESTAS SIMULADAS: NO SE CONSULTÓ NINGÚN DETECTOR'
            : null,
        'TextTrace: resumen del análisis',
        `Fecha: ${new Date().toLocaleString('es')}`,
        `Puntuación de IA: ${Math.round(result.aiScore)} %`,
        `Veredicto: ${verdictFor(result.aiScore, result.agreement, result.mixed).title}`,
        '',
        ...result.detectors.map((detector) =>
            detector.aiScore === null
                ? `${detector.name}: sin resultado. ${detector.detail ?? ''}`.trim()
                : `${detector.name}: ${Math.round(detector.aiScore)} %${detector.label ? ` (${detector.label})` : ''}`,
        ),
        result.detectors.length > 0 ? AGREEMENT_NOTES[result.agreement] : null,
        '',
        `Frases marcadas: ${flagged.length} de ${result.sentences.length}`,
        ...flagged.map(
            (sentence) =>
                `- (${Math.round(sentence.aiProbability)} %) ${sentence.text}`,
        ),
        '',
        'Este resultado es una estimación y no demuestra por sí solo quién escribió el texto.',
    ]
        .filter((line) => line !== null)
        .join('\n');
}
