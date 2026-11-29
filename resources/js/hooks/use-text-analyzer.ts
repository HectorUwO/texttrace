import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { analyzeText, EngineUnavailableError } from '@/lib/texttrace/analyze';
import { assessText } from '@/lib/texttrace/assess';
import { EXAMPLE_RESULT, EXAMPLE_TEXT } from '@/lib/texttrace/example';
import { extractText } from '@/lib/texttrace/extract';
import { MAX_CHARACTERS, MIN_WORDS } from '@/lib/texttrace/limits';
import { countWords } from '@/lib/texttrace/text';
import type {
    AnalysisResult,
    Assessment,
    ExtractionProgress,
    ExtractionResult,
} from '@/lib/texttrace/types';

type Draft = { text: string; source: ExtractionResult | null };

export type AnalysisState =
    | { status: 'idle' }
    | { status: 'analyzing' }
    | { status: 'unavailable' }
    | { status: 'error'; message: string }
    | {
          status: 'done';
          result: AnalysisResult;
          /** Lo que había escrito antes de abrir el ejemplo. */
          draftBeforeExample: Draft | null;
      };

/** La evaluación en palabras llega después del resultado de los detectores. */
export type AssessmentState =
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'unavailable' }
    | { status: 'done'; assessment: Assessment };

export type Extraction = ExtractionProgress & { fileName: string };

const EMPTY_DRAFT: Draft = { text: '', source: null };

/** Un solo aviso a la vez, para que "Deshacer" siempre sea el último cambio. */
const UNDO_TOAST = 'texttrace-undo';

export function useTextAnalyzer({
    startWithExample = false,
}: {
    /** Abre la página mostrando el resultado de ejemplo. */
    startWithExample?: boolean;
} = {}) {
    const [draft, setDraft] = useState<Draft>(
        startWithExample ? { text: EXAMPLE_TEXT, source: null } : EMPTY_DRAFT,
    );
    const [extraction, setExtraction] = useState<Extraction | null>(null);
    const [fileError, setFileError] = useState<string | null>(null);
    const [analysis, setAnalysis] = useState<AnalysisState>(
        startWithExample
            ? {
                  status: 'done',
                  result: EXAMPLE_RESULT,
                  draftBeforeExample: EMPTY_DRAFT,
              }
            : { status: 'idle' },
    );
    const [assessment, setAssessment] = useState<AssessmentState>({
        status: 'idle',
    });
    const extractionRef = useRef<AbortController | null>(null);
    const analysisRef = useRef<AbortController | null>(null);

    useEffect(
        () => () => {
            extractionRef.current?.abort();
            analysisRef.current?.abort();
        },
        [],
    );

    /** El texto propio, aunque en pantalla esté el ejemplo. */
    const ownDraft =
        analysis.status === 'done' && analysis.draftBeforeExample
            ? analysis.draftBeforeExample
            : draft;

    const resetAnalysis = () => {
        analysisRef.current?.abort();
        setAnalysis({ status: 'idle' });
        setAssessment({ status: 'idle' });
    };

    const replaceDraft = (next: Draft, message: string) => {
        const previous = ownDraft;

        resetAnalysis();
        setDraft(next);

        if (previous.text.trim()) {
            toast(message, {
                id: UNDO_TOAST,
                action: {
                    label: 'Deshacer',
                    onClick: () => {
                        resetAnalysis();
                        setDraft(previous);
                    },
                },
            });
        }
    };

    const setText = (text: string) => {
        toast.dismiss(UNDO_TOAST);
        resetAnalysis();
        setFileError(null);
        setDraft((current) => ({
            text,
            source: text ? current.source : null,
        }));
    };

    const cancelExtraction = () => {
        extractionRef.current?.abort();
        extractionRef.current = null;
        setExtraction(null);
    };

    const loadFile = async (file: File) => {
        cancelExtraction();
        setFileError(null);

        const controller = new AbortController();
        const isCurrent = () => extractionRef.current === controller;
        extractionRef.current = controller;
        setExtraction({
            fileName: file.name,
            stage: 'Leyendo el archivo',
            ratio: null,
        });

        try {
            const source = await extractText(file, {
                signal: controller.signal,
                onProgress: (progress) => {
                    if (isCurrent()) {
                        setExtraction({ fileName: file.name, ...progress });
                    }
                },
            });

            if (isCurrent()) {
                replaceDraft(
                    { text: source.text, source },
                    'Reemplacé tu texto con el del archivo.',
                );
            }
        } catch (error) {
            if (isCurrent()) {
                setFileError(
                    error instanceof Error
                        ? error.message
                        : 'No pude leer el archivo.',
                );
            }
        } finally {
            if (isCurrent()) {
                extractionRef.current = null;
                setExtraction(null);
            }
        }
    };

    const clear = () => {
        cancelExtraction();
        setFileError(null);
        replaceDraft(EMPTY_DRAFT, 'Borré el texto.');
    };

    const canAnalyze =
        countWords(draft.text) >= MIN_WORDS &&
        draft.text.length <= MAX_CHARACTERS &&
        !extraction &&
        analysis.status !== 'analyzing';

    const analyze = async () => {
        if (!canAnalyze) {
            return;
        }

        const controller = new AbortController();
        analysisRef.current = controller;
        setFileError(null);
        setAnalysis({ status: 'analyzing' });
        setAssessment({ status: 'idle' });

        let result: AnalysisResult;

        try {
            result = await analyzeText(draft.text, controller.signal);
        } catch (error) {
            if (controller.signal.aborted) {
                return;
            }

            setAnalysis(
                error instanceof EngineUnavailableError
                    ? { status: 'unavailable' }
                    : {
                          status: 'error',
                          message:
                              error instanceof Error
                                  ? error.message
                                  : 'No se pudo completar el análisis.',
                      },
            );

            return;
        }

        if (controller.signal.aborted) {
            return;
        }

        setAnalysis({ status: 'done', result, draftBeforeExample: null });

        // Con respuestas simuladas no hay nada real que evaluar.
        if (result.mock) {
            return;
        }

        setAssessment({ status: 'loading' });

        try {
            const evaluation = await assessText(
                draft.text,
                result,
                controller.signal,
            );

            if (!controller.signal.aborted) {
                setAssessment({ status: 'done', assessment: evaluation });
            }
        } catch {
            if (!controller.signal.aborted) {
                setAssessment({ status: 'unavailable' });
            }
        }
    };

    const showExample = () => {
        cancelExtraction();
        analysisRef.current?.abort();
        setFileError(null);
        setDraft({ text: EXAMPLE_TEXT, source: null });
        setAssessment({ status: 'idle' });
        setAnalysis({
            status: 'done',
            result: EXAMPLE_RESULT,
            draftBeforeExample: ownDraft,
        });
    };

    /** Vuelve al editor; al salir del ejemplo recupera el texto propio. */
    const edit = () => {
        setDraft(ownDraft);
        resetAnalysis();
    };

    return {
        text: draft.text,
        source: draft.source,
        extraction,
        fileError,
        analysis,
        assessment,
        canAnalyze,
        setText,
        loadFile,
        cancelExtraction,
        clear,
        analyze,
        showExample,
        edit,
    };
}

export type TextAnalyzer = ReturnType<typeof useTextAnalyzer>;
