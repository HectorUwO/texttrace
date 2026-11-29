export type SourceKind = 'txt' | 'docx' | 'pptx' | 'pdf' | 'image';

export type ExtractionResult = {
    fileName: string;
    kind: SourceKind;
    text: string;
    /** Resumen corto de lo leído, por ejemplo "12 diapositivas". */
    detail: string;
    warnings: string[];
};

export type ExtractionProgress = {
    stage: string;
    /** Avance de 0 a 1, o null cuando no se puede medir. */
    ratio: number | null;
};

export type ExtractionOptions = {
    signal: AbortSignal;
    onProgress: (progress: ExtractionProgress) => void;
};

export type SentenceResult = {
    text: string;
    /** Probabilidad de 0 a 100 de que la frase sea generada por IA. */
    aiProbability: number;
    /** Lo que dijo cada detector sobre la frase, si la evaluó. */
    a?: number | null;
    b?: number | null;
};

export type DetectorId = 'a' | 'b';

/**
 * ok: respondió. error: falló la consulta. skipped: no está configurado.
 * budget: se alcanzó el tope de consumo y ya no se consulta.
 */
export type DetectorStatus = 'ok' | 'error' | 'skipped' | 'budget';

export type DetectorResult = {
    id: DetectorId;
    name: string;
    status: DetectorStatus;
    /** Puntuación de 0 a 100, o null si el detector no respondió. */
    aiScore: number | null;
    /** Clasificación en palabras del propio detector, por ejemplo "Mixto". */
    label: string | null;
    /** Explicación cuando el detector no respondió. */
    detail: string | null;
    /** El detector no respondió y la puntuación es una estimación de respaldo. */
    fallback?: boolean;
};

/**
 * agree: los dos detectores caen en el mismo nivel. partial: niveles vecinos.
 * disagree: uno ve un texto humano y el otro uno de IA. single: respondió uno.
 */
export type Agreement = 'agree' | 'partial' | 'disagree' | 'single';

export type AnalysisResult = {
    /** Puntuación global de 0 a 100: promedio de los detectores. */
    aiScore: number;
    sentences: SentenceResult[];
    detectors: DetectorResult[];
    agreement: Agreement;
    /** El servicio respondió con datos simulados, sin consultar detectores. */
    mock: boolean;
    /** Una parte del texto muestra indicios de IA y otra no. */
    mixed: boolean;
    /** El resultado se basa en una muestra del texto. */
    sampled: boolean;
};

/**
 * none: no se encontraron coincidencias. possible y likely: algún pasaje
 * coincide con una fuente publicada.
 */
export type PlagiarismLevel = 'none' | 'possible' | 'likely';

/** Evaluación en palabras que acompaña a los detectores. */
export type Assessment = {
    description: string;
    traits: string[];
    /** Cómo leer los resultados de los detectores para este texto. */
    reading: string;
    plagiarism: {
        level: PlagiarismLevel;
        explanation: string;
        matches: { source: string; fragment: string }[];
    };
    /** Páginas que devolvió la búsqueda web. */
    sources: { title: string; url: string }[];
    /** Búsquedas que se hicieron; vacío si no se pudo buscar en la web. */
    searches: string[];
};

/** Un error cuyo mensaje se puede mostrar tal cual a la persona. */
export class ExtractionError extends Error {}
