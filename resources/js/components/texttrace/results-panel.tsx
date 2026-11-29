import {
    CheckCheck,
    CircleSlash2,
    Download,
    GitCompareArrows,
    PlugZap,
    RotateCw,
    TriangleAlert,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
    HIGHLIGHT_STYLES,
    LEVEL_COLORS,
    LEVEL_LABELS,
} from '@/components/texttrace/highlight-styles';
import { CountUp, EASE_OUT } from '@/components/texttrace/motion';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { TextAnalyzer } from '@/hooks/use-text-analyzer';
import { downloadPdfReport } from '@/lib/texttrace/report';
import type {
    Agreement,
    AnalysisResult,
    DetectorResult,
} from '@/lib/texttrace/types';
import {
    AGREEMENT_NOTES,
    buildReport,
    levelFor,
    SAMPLE_NOTE,
    verdictFor,
} from '@/lib/texttrace/verdict';
import type { Level } from '@/lib/texttrace/verdict';

const LEVELS: Level[] = ['high', 'medium', 'low'];
const RADIUS = 52;

const BAR_COLORS: Record<Level, string> = {
    high: 'bg-trace-ai',
    medium: 'bg-trace-doubt',
    low: 'bg-trace-human',
};

const AGREEMENT_ICONS: Record<Agreement, typeof CheckCheck> = {
    agree: CheckCheck,
    partial: GitCompareArrows,
    disagree: CircleSlash2,
    single: TriangleAlert,
};

function ScoreRing({ score, muted }: { score: number; muted: boolean }) {
    return (
        <div className="relative mx-auto size-40">
            <svg viewBox="0 0 120 120" className="size-full -rotate-90">
                <circle
                    cx="60"
                    cy="60"
                    r={RADIUS}
                    fill="none"
                    strokeWidth="10"
                    className="stroke-ink/10 dark:stroke-white/10"
                />
                <motion.circle
                    cx="60"
                    cy="60"
                    r={RADIUS}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="10"
                    strokeLinecap="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: score / 100 }}
                    transition={{ duration: 1.2, ease: EASE_OUT }}
                    className={
                        muted
                            ? 'text-ink/35 dark:text-white/35'
                            : LEVEL_COLORS[levelFor(score)]
                    }
                />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-4xl font-extrabold">
                    <CountUp value={score} duration={1.2} suffix="%" />
                </span>
                <span className="text-xs text-ink/60 dark:text-white/60">
                    indicios de IA
                </span>
            </div>
        </div>
    );
}

function DetectorRow({
    detector,
    index,
}: {
    detector: DetectorResult;
    index: number;
}) {
    const delay = 0.35 + index * 0.2;

    return (
        <li className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold">{detector.name}</span>
                {detector.aiScore === null ? (
                    <span className="text-ink/60 dark:text-white/60">
                        Sin resultado
                    </span>
                ) : (
                    <span className="flex items-baseline gap-2">
                        {detector.label && (
                            <span className="text-ink/60 dark:text-white/60">
                                {detector.label}
                            </span>
                        )}
                        <span className="font-semibold">
                            <CountUp
                                value={detector.aiScore}
                                delay={delay}
                                suffix="%"
                            />
                        </span>
                    </span>
                )}
            </div>
            {detector.aiScore === null ? (
                <p className="text-xs text-ink/60 dark:text-white/60">
                    {detector.detail}
                </p>
            ) : (
                <div className="h-2 overflow-hidden rounded-full bg-ink/10 dark:bg-white/10">
                    <motion.div
                        className={`h-full rounded-full ${BAR_COLORS[levelFor(detector.aiScore)]}`}
                        initial={{ width: 0 }}
                        animate={{ width: `${detector.aiScore}%` }}
                        transition={{ delay, duration: 1, ease: EASE_OUT }}
                    />
                </div>
            )}
            {detector.fallback && detector.detail && (
                <p className="text-xs text-amber-800 dark:text-amber-300">
                    {detector.detail}
                </p>
            )}
        </li>
    );
}

function downloadReport(result: AnalysisResult, isExample: boolean): void {
    const url = URL.createObjectURL(
        new Blob([buildReport(result, isExample)], {
            type: 'text/plain;charset=utf-8',
        }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'texttrace-resumen.txt';
    link.click();
    URL.revokeObjectURL(url);
}

function ReportButton({
    analyzer,
    result,
    isExample,
}: {
    analyzer: TextAnalyzer;
    result: AnalysisResult;
    isExample: boolean;
}) {
    const [isPreparing, setIsPreparing] = useState(false);
    // El ejemplo y las respuestas simuladas no pasaron por los detectores:
    // no hay nada que el servicio pueda firmar.
    const canSign = !isExample && !result.mock;

    const download = async () => {
        if (!canSign) {
            downloadReport(result, isExample);

            return;
        }

        setIsPreparing(true);

        try {
            await downloadPdfReport(analyzer.text, analyzer.source);
        } catch {
            toast(
                'No se pudo generar el PDF. Se descargó el resumen en texto.',
            );
            downloadReport(result, isExample);
        } finally {
            setIsPreparing(false);
        }
    };

    return (
        <Button
            variant="outline"
            className="w-full"
            disabled={isPreparing}
            onClick={() => void download()}
        >
            {isPreparing ? <Spinner /> : <Download />}
            {canSign ? 'Descargar informe en PDF' : 'Descargar resumen'}
        </Button>
    );
}

function Result({
    analyzer,
    result,
    isExample,
}: {
    analyzer: TextAnalyzer;
    result: AnalysisResult;
    isExample: boolean;
}) {
    const verdict = verdictFor(result.aiScore, result.agreement, result.mixed);
    const AgreementIcon = AGREEMENT_ICONS[result.agreement];

    return (
        <div className="space-y-5">
            {isExample && (
                <p className="rounded-lg bg-violet-100 px-3 py-2 text-center text-sm font-semibold text-violet-900 dark:bg-violet-950 dark:text-violet-200">
                    Ejemplo con datos ficticios
                </p>
            )}

            {result.mock && (
                <p className="rounded-lg bg-amber-100 px-3 py-2 text-center text-sm font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                    Respuestas simuladas: no se consultó ningún detector
                </p>
            )}

            <ScoreRing score={result.aiScore} muted={result.mixed} />

            <div className="space-y-1 text-center">
                <p className="font-display text-xl font-bold text-balance">
                    {verdict.title}
                </p>
                <p className="text-sm text-ink/70 dark:text-white/70">
                    {verdict.description}
                </p>
                {result.sampled && (
                    <p className="text-xs text-ink/60 dark:text-white/60">
                        {SAMPLE_NOTE}
                    </p>
                )}
            </div>

            {result.detectors.length > 0 && (
                <div className="space-y-3 rounded-xl bg-ink/5 p-4 dark:bg-white/5">
                    <ul className="space-y-3">
                        {result.detectors.map((detector, index) => (
                            <DetectorRow
                                key={detector.id}
                                detector={detector}
                                index={index}
                            />
                        ))}
                    </ul>
                    <p className="flex items-center gap-2 border-t border-ink/10 pt-3 text-sm font-medium dark:border-white/10">
                        <AgreementIcon className="size-4 shrink-0" />
                        {AGREEMENT_NOTES[result.agreement]}
                    </p>
                </div>
            )}

            <ul className="divide-y divide-ink/10 text-sm dark:divide-white/10">
                {LEVELS.map((level) => (
                    <li
                        key={level}
                        className="flex items-center justify-between gap-3 py-2"
                    >
                        <span
                            className={`rounded-sm px-1 ${HIGHLIGHT_STYLES[level]}`}
                        >
                            {LEVEL_LABELS[level]}
                        </span>
                        <span className="text-ink/70 tabular-nums dark:text-white/70">
                            {
                                result.sentences.filter(
                                    (sentence) =>
                                        levelFor(sentence.aiProbability) ===
                                        level,
                                ).length
                            }{' '}
                            de {result.sentences.length} frases
                        </span>
                    </li>
                ))}
            </ul>

            <ReportButton
                analyzer={analyzer}
                result={result}
                isExample={isExample}
            />

            <p className="text-xs text-ink/60 dark:text-white/60">
                Es una estimación. No demuestra por sí sola quién escribió el
                texto.
            </p>
        </div>
    );
}

function Analyzing() {
    return (
        <div role="status" className="space-y-6 py-2">
            <span className="sr-only">Analizando el texto</span>
            <div className="relative h-40 overflow-hidden rounded-xl bg-ink/5 dark:bg-white/5">
                <div className="space-y-3 p-5">
                    {[92, 78, 96, 64, 85].map((width, index) => (
                        <span
                            key={index}
                            className="block h-2.5 rounded-full bg-ink/10 dark:bg-white/10"
                            style={{ width: `${width}%` }}
                        />
                    ))}
                </div>
                <span className="tt-scan absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-transparent via-trace-human/40 to-transparent" />
            </div>
            <ul className="space-y-2 text-sm">
                {['Detector A', 'Detector B'].map((name, index) => (
                    <li key={name} className="flex items-center gap-2">
                        <motion.span
                            className="size-2 rounded-full bg-trace-human"
                            animate={{ opacity: [0.25, 1, 0.25] }}
                            transition={{
                                duration: 1.2,
                                repeat: Infinity,
                                delay: index * 0.3,
                            }}
                        />
                        Consultando {name}
                    </li>
                ))}
            </ul>
        </div>
    );
}

export default function ResultsPanel({ analyzer }: { analyzer: TextAnalyzer }) {
    const { analysis } = analyzer;

    return (
        <aside
            aria-live="polite"
            aria-label="Resultado del análisis"
            className="overflow-hidden rounded-2xl border border-ink/10 bg-white p-6 shadow-[0_30px_60px_-40px_rgb(14_31_28_/_0.55)] dark:border-white/10 dark:bg-neutral-900"
        >
            <AnimatePresence mode="wait" initial={false}>
                <motion.div
                    key={analysis.status}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.28, ease: EASE_OUT }}
                >
                    {analysis.status === 'idle' && (
                        <div className="space-y-5">
                            <h2 className="font-display text-lg font-bold">
                                Tu resultado aparecerá aquí
                            </h2>
                            <ol className="space-y-4 text-sm text-ink/70 dark:text-white/70">
                                <li>
                                    <strong className="block text-ink dark:text-white">
                                        Dos lecturas, lado a lado
                                    </strong>
                                    La puntuación de cada detector y si
                                    coinciden.
                                </li>
                                <li>
                                    <strong className="block text-ink dark:text-white">
                                        Frases marcadas en tu propio texto
                                    </strong>
                                    <span
                                        className={`rounded-sm px-1 ${HIGHLIGHT_STYLES.high}`}
                                    >
                                        {LEVEL_LABELS.high}
                                    </span>{' '}
                                    y{' '}
                                    <span
                                        className={`rounded-sm px-1 ${HIGHLIGHT_STYLES.medium}`}
                                    >
                                        {LEVEL_LABELS.medium.toLowerCase()}
                                    </span>
                                </li>
                                <li>
                                    <strong className="block text-ink dark:text-white">
                                        Un resumen para descargar
                                    </strong>
                                    Para guardarlo o compartirlo.
                                </li>
                            </ol>
                        </div>
                    )}

                    {analysis.status === 'analyzing' && <Analyzing />}

                    {analysis.status === 'unavailable' && (
                        <div className="space-y-4 text-center">
                            <PlugZap className="mx-auto size-10 text-amber-500" />
                            <h2 className="font-display text-lg font-bold text-balance">
                                El análisis no está disponible
                            </h2>
                            <p className="text-sm text-ink/70 dark:text-white/70">
                                Tu texto está listo, pero no hay conexión con
                                los detectores. Espera un momento y vuelve a
                                intentarlo.
                            </p>
                            <div className="grid gap-2">
                                <Button
                                    variant="outline"
                                    onClick={() => void analyzer.analyze()}
                                >
                                    <RotateCw />
                                    Reintentar
                                </Button>
                                <Button
                                    variant="ghost"
                                    onClick={analyzer.showExample}
                                >
                                    Ver un resultado de ejemplo
                                </Button>
                            </div>
                        </div>
                    )}

                    {analysis.status === 'error' && (
                        <div className="space-y-4 text-center">
                            <TriangleAlert className="mx-auto size-10 text-red-500" />
                            <h2 className="font-display text-lg font-bold">
                                No se completó el análisis
                            </h2>
                            <p className="text-sm text-ink/70 dark:text-white/70">
                                {analysis.message}
                            </p>
                            <Button
                                variant="outline"
                                className="w-full"
                                onClick={() => void analyzer.analyze()}
                            >
                                <RotateCw />
                                Reintentar
                            </Button>
                        </div>
                    )}

                    {analysis.status === 'done' && (
                        <Result
                            analyzer={analyzer}
                            result={analysis.result}
                            isExample={!!analysis.draftBeforeExample}
                        />
                    )}
                </motion.div>
            </AnimatePresence>
        </aside>
    );
}
