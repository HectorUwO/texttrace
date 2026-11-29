import {
    BookOpenText,
    CircleCheck,
    ExternalLink,
    Search,
    SearchCheck,
    TriangleAlert,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { EASE_OUT } from '@/components/texttrace/motion';
import type { TextAnalyzer } from '@/hooks/use-text-analyzer';
import type { Assessment, PlagiarismLevel } from '@/lib/texttrace/types';

const PLAGIARISM: Record<
    PlagiarismLevel,
    { title: string; icon: typeof CircleCheck; tone: string }
> = {
    none: {
        title: 'No se encontraron coincidencias',
        icon: CircleCheck,
        tone: 'bg-trace-human/12 text-trace-human',
    },
    possible: {
        title: 'Posible coincidencia con una fuente',
        icon: SearchCheck,
        tone: 'bg-trace-doubt/15 text-amber-700 dark:text-amber-300',
    },
    likely: {
        title: 'Coincide con una fuente publicada',
        icon: TriangleAlert,
        tone: 'bg-trace-ai/15 text-orange-700 dark:text-orange-300',
    },
};

function Block({
    title,
    delay,
    children,
}: {
    title: string;
    delay: number;
    children: ReactNode;
}) {
    return (
        <motion.section
            className="space-y-2"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay, duration: 0.55, ease: EASE_OUT }}
        >
            <h3 className="font-display text-lg font-bold">{title}</h3>
            {children}
        </motion.section>
    );
}

const LOADING_STEPS = [
    'Describiendo el texto',
    'Leyendo los resultados',
    'Buscando coincidencias en la web',
];

function Loading() {
    return (
        <div role="status" className="space-y-5">
            <p className="font-display text-lg font-bold">
                Generando la evaluación
                <span className="ml-2 text-sm font-normal text-ink/60 dark:text-white/60">
                    Puede tardar hasta medio minuto
                </span>
            </p>
            <div className="relative h-44 overflow-hidden rounded-xl bg-ink/5 dark:bg-white/5">
                <div className="grid gap-x-10 gap-y-3 p-5 sm:grid-cols-2">
                    {[94, 82, 97, 70, 88, 76, 91, 58].map((width, index) => (
                        <span
                            key={index}
                            className="block h-2.5 rounded-full bg-ink/10 dark:bg-white/10"
                            style={{ width: `${width}%` }}
                        />
                    ))}
                </div>
                <span className="tt-scan absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-transparent via-trace-human/40 to-transparent [--tt-scan-distance:9.5rem]" />
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                {LOADING_STEPS.map((step, index) => (
                    <li key={step} className="flex items-center gap-2">
                        <motion.span
                            className="size-2 rounded-full bg-trace-human"
                            animate={{ opacity: [0.25, 1, 0.25] }}
                            transition={{
                                duration: 1.2,
                                repeat: Infinity,
                                delay: index * 0.3,
                            }}
                        />
                        {step}
                    </li>
                ))}
            </ul>
        </div>
    );
}

function Plagiarism({ assessment }: { assessment: Assessment }) {
    const { plagiarism, searches, sources } = assessment;
    const style = PLAGIARISM[plagiarism.level];
    const searched = searches.length > 0;

    return (
        <div className="space-y-4">
            <p
                className={`flex items-center gap-2 rounded-xl px-4 py-3 font-semibold ${style.tone}`}
            >
                <style.icon className="size-5 shrink-0" />
                {style.title}
            </p>

            {plagiarism.explanation && (
                <p className="leading-7 text-ink/80 dark:text-white/80">
                    {plagiarism.explanation}
                </p>
            )}

            {plagiarism.matches.length > 0 && (
                <ul className="space-y-3">
                    {plagiarism.matches.map((match) => (
                        <li
                            key={`${match.source}-${match.fragment}`}
                            className="space-y-1 border-l-[3px] border-trace-ai pl-4"
                        >
                            <p className="font-semibold">{match.source}</p>
                            {match.fragment && (
                                <p className="text-sm leading-6 text-ink/70 dark:text-white/70">
                                    «{match.fragment}»
                                </p>
                            )}
                        </li>
                    ))}
                </ul>
            )}

            {searched ? (
                <div className="space-y-2 text-sm">
                    <p className="flex items-center gap-2 font-medium">
                        <Search className="size-4" />
                        {searches.length === 1
                            ? 'Se hizo 1 búsqueda en la web'
                            : `Se hicieron ${searches.length} búsquedas en la web`}
                    </p>
                    <ul className="space-y-1 text-ink/65 dark:text-white/65">
                        {searches.map((query) => (
                            <li key={query} className="truncate">
                                {query}
                            </li>
                        ))}
                    </ul>
                </div>
            ) : (
                <p className="text-sm text-ink/65 dark:text-white/65">
                    Esta vez no se pudo buscar en la web: la revisión se basa
                    solo en lo que el modelo reconoce.
                </p>
            )}

            {sources.length > 0 && (
                <ul className="flex flex-wrap gap-2 text-sm">
                    {sources.map((source) => (
                        <li key={source.url}>
                            <a
                                href={source.url}
                                target="_blank"
                                rel="noreferrer noopener"
                                className="inline-flex max-w-64 items-center gap-1.5 rounded-full border border-ink/15 px-3 py-1 transition-colors hover:bg-ink hover:text-paper dark:border-white/20 dark:hover:bg-paper dark:hover:text-ink"
                            >
                                <span className="truncate">{source.title}</span>
                                <ExternalLink className="size-3.5 shrink-0" />
                            </a>
                        </li>
                    ))}
                </ul>
            )}

            <p className="text-xs text-ink/60 dark:text-white/60">
                No sustituye a un servicio antiplagio: solo cubre lo que aparece
                en la búsqueda web y lo que el modelo reconoce. Que no haya
                coincidencias no garantiza que el texto sea original.
            </p>
        </div>
    );
}

function Content({ assessment }: { assessment: Assessment }) {
    return (
        <div className="space-y-8">
            {/* Dos columnas de peso parecido: lo que dice el texto y el
                resultado a la izquierda, la revisión de fuentes a la derecha. */}
            <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
                <div className="space-y-7">
                    <Block title="De qué trata" delay={0}>
                        <p className="leading-7 text-ink/80 dark:text-white/80">
                            {assessment.description}
                        </p>
                    </Block>

                    {assessment.reading && (
                        <Block title="Cómo leer el resultado" delay={0.1}>
                            <p className="leading-7 text-ink/80 dark:text-white/80">
                                {assessment.reading}
                            </p>
                        </Block>
                    )}
                </div>

                <Block title="Indicios de plagio" delay={0.2}>
                    <Plagiarism assessment={assessment} />
                </Block>
            </div>

            {assessment.traits.length > 0 && (
                <div className="border-t border-ink/10 pt-7 dark:border-white/10">
                    <Block title="Rasgos de la escritura" delay={0.3}>
                        <ul className="grid gap-x-12 gap-y-3 pt-1 lg:grid-cols-2">
                            {assessment.traits.map((trait) => (
                                <li
                                    key={trait}
                                    className="flex gap-3 leading-7 text-ink/80 dark:text-white/80"
                                >
                                    <span className="mt-3 size-1.5 shrink-0 rounded-full bg-trace-human" />
                                    {trait}
                                </li>
                            ))}
                        </ul>
                    </Block>
                </div>
            )}
        </div>
    );
}

export default function AssessmentPanel({
    analyzer,
}: {
    analyzer: TextAnalyzer;
}) {
    const { assessment } = analyzer;

    if (assessment.status === 'idle') {
        return null;
    }

    return (
        <section
            aria-live="polite"
            aria-label="Evaluación del texto"
            className="relative rounded-2xl border border-ink/10 bg-white p-6 shadow-[0_30px_60px_-40px_rgb(14_31_28_/_0.55)] sm:p-8 dark:border-white/10 dark:bg-neutral-900"
        >
            <header className="mb-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-tight">
                    <BookOpenText className="size-6 text-trace-human" />
                    Evaluación del texto
                </h2>
                <p className="text-sm text-ink/60 dark:text-white/60">
                    Escrita por un modelo de IA. Puede equivocarse.
                </p>
            </header>

            <AnimatePresence mode="wait" initial={false}>
                <motion.div
                    key={assessment.status}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25 }}
                >
                    {assessment.status === 'loading' && <Loading />}

                    {assessment.status === 'unavailable' && (
                        <p className="text-ink/70 dark:text-white/70">
                            No se pudo generar la evaluación esta vez. El
                            resultado de los detectores no cambia.
                        </p>
                    )}

                    {assessment.status === 'done' && (
                        <Content assessment={assessment.assessment} />
                    )}
                </motion.div>
            </AnimatePresence>
        </section>
    );
}
