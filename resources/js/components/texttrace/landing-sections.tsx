import { CheckCheck, CircleSlash2, GitCompareArrows } from 'lucide-react';
import { motion, useScroll, useSpring, useTransform } from 'motion/react';
import type { MotionValue } from 'motion/react';
import { useId, useRef, useState } from 'react';
import { LEVEL_COLORS } from '@/components/texttrace/highlight-styles';
import { Reveal } from '@/components/texttrace/motion';
import type { Agreement } from '@/lib/texttrace/types';
import {
    AGREEMENT_NOTES,
    agreementFor,
    combinedScore,
    levelFor,
    verdictFor,
} from '@/lib/texttrace/verdict';

/* --- Cómo funciona ------------------------------------------------------- */

const STEPS = [
    {
        title: 'Agrega tu contenido',
        description:
            'Escribe, pega, arrastra un documento o pega una captura de pantalla en el mismo cuadro. Las imágenes se transcriben con un modelo de IA.',
    },
    {
        title: 'Revisa el texto leído',
        description:
            'Antes de analizar ves exactamente qué se extrajo y puedes corregirlo. Lo que está en el cuadro es lo que se envía.',
    },
    {
        title: 'Compara las dos lecturas',
        description:
            'Dos detectores puntúan el texto por separado y un evaluador lo describe. Ves la puntuación de cada uno, si coinciden y las frases marcadas dentro de tu texto.',
    },
];

function Step({
    index,
    progress,
}: {
    index: number;
    progress: MotionValue<number>;
}) {
    const step = STEPS[index];
    const start = index / STEPS.length;
    const opacity = useTransform(
        progress,
        [start - 0.12, start + 0.08],
        [0.3, 1],
    );
    const scale = useTransform(
        progress,
        [start - 0.12, start + 0.08],
        [0.6, 1],
    );

    return (
        <motion.li
            style={{ opacity }}
            className="relative grid grid-cols-[3.5rem_1fr] gap-5 pb-14 last:pb-0 sm:grid-cols-[5rem_1fr] sm:gap-8"
        >
            <motion.span
                style={{ scale }}
                className="relative z-10 flex size-14 items-center justify-center rounded-full bg-ink font-display text-2xl font-extrabold text-paper sm:size-20 sm:text-4xl dark:bg-paper dark:text-ink"
            >
                {index + 1}
            </motion.span>
            <div className="space-y-2 pt-2 sm:pt-5">
                <h3 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                    {step.title}
                </h3>
                <p className="max-w-xl text-base leading-7 text-ink/70 dark:text-white/70">
                    {step.description}
                </p>
            </div>
        </motion.li>
    );
}

export function HowItWorks() {
    const listRef = useRef<HTMLOListElement>(null);
    const { scrollYProgress } = useScroll({
        target: listRef,
        offset: ['start 0.75', 'end 0.55'],
    });
    const progress = useSpring(scrollYProgress, {
        stiffness: 90,
        damping: 24,
    });

    return (
        <section
            id="como-funciona"
            className="mx-auto grid max-w-6xl scroll-mt-24 gap-10 px-4 py-24 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16"
        >
            <Reveal className="lg:sticky lg:top-28 lg:self-start">
                <h2 className="font-display text-4xl leading-[1.02] font-extrabold tracking-[-0.03em] text-balance sm:text-5xl">
                    Del archivo al resultado en tres pasos
                </h2>
                <p className="mt-4 max-w-sm text-lg text-ink/70 dark:text-white/70">
                    Nada se analiza sin que antes veas el texto que se leyó.
                </p>
            </Reveal>

            <ol ref={listRef} className="relative">
                <span
                    aria-hidden
                    className="absolute top-0 bottom-0 left-7 w-px bg-ink/15 sm:left-10 dark:bg-white/15"
                />
                <motion.span
                    aria-hidden
                    style={{ scaleY: progress }}
                    className="absolute top-0 bottom-0 left-7 w-[3px] origin-top -translate-x-px rounded-full bg-trace-human sm:left-10"
                />
                {STEPS.map((step, index) => (
                    <Step key={step.title} index={index} progress={progress} />
                ))}
            </ol>
        </section>
    );
}

/* --- Dos detectores ------------------------------------------------------ */

const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const PRESETS: { label: string; first: number; second: number }[] = [
    { label: 'Coinciden', first: 88, second: 79 },
    { label: 'Coinciden en parte', first: 72, second: 48 },
    { label: 'Se contradicen', first: 91, second: 12 },
];

const AGREEMENT_ICONS: Record<Agreement, typeof CheckCheck> = {
    agree: CheckCheck,
    partial: GitCompareArrows,
    disagree: CircleSlash2,
    single: GitCompareArrows,
};

function Slider({
    name,
    value,
    onChange,
}: {
    name: string;
    value: number;
    onChange: (value: number) => void;
}) {
    const id = useId();

    return (
        <div className="space-y-2">
            <div className="flex items-baseline justify-between">
                <label htmlFor={id} className="font-semibold">
                    {name}
                </label>
                <span
                    className={`font-display text-2xl font-bold tabular-nums ${LEVEL_COLORS[levelFor(value)]}`}
                >
                    {value}%
                </span>
            </div>
            <input
                id={id}
                type="range"
                min={0}
                max={100}
                value={value}
                onChange={(event) => onChange(Number(event.target.value))}
                className="tt-range"
            />
        </div>
    );
}

export function TwoDetectors() {
    const [first, setFirst] = useState(PRESETS[0].first);
    const [second, setSecond] = useState(PRESETS[0].second);
    const score = combinedScore(first, second);
    const agreement = agreementFor(first, second);
    const verdict = verdictFor(score, agreement);
    const Icon = AGREEMENT_ICONS[agreement];
    const ringColor = LEVEL_COLORS[levelFor(score)];

    return (
        <section
            id="dos-detectores"
            className="scroll-mt-24 bg-ink py-24 text-paper dark:bg-black/40"
        >
            <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:gap-20">
                <Reveal>
                    <h2 className="font-display text-4xl leading-[1.02] font-extrabold tracking-[-0.03em] text-balance sm:text-5xl">
                        Dos detectores ven más que uno
                    </h2>
                    <div className="mt-5 max-w-lg space-y-4 text-lg leading-8 text-paper/75">
                        <p>
                            Ningún detector acierta siempre, y cada uno falla
                            con textos distintos. Por eso TextTrace usa dos
                            detectores que funcionan de forma diferente y
                            combina sus puntuaciones con el doble de peso para
                            el Detector B, el que mejor resistió los textos
                            reescritos en las pruebas.
                        </p>
                        <p>
                            Desde 60 % el resultado se presenta como probable
                            IA, aunque los detectores no coincidan; en ese caso
                            la página avisa de la discrepancia.
                        </p>
                    </div>
                </Reveal>

                <Reveal delay={0.15}>
                    <div className="rounded-[1.75rem] bg-paper p-6 text-ink shadow-2xl sm:p-8 dark:bg-neutral-900 dark:text-neutral-100">
                        <p className="text-sm font-medium text-ink/65 dark:text-white/65">
                            Mueve los controles para ver cómo se combinan
                        </p>

                        <div className="mt-5 grid items-center gap-8 sm:grid-cols-[1fr_9rem]">
                            <div className="space-y-6">
                                <Slider
                                    name="Detector A"
                                    value={first}
                                    onChange={setFirst}
                                />
                                <Slider
                                    name="Detector B"
                                    value={second}
                                    onChange={setSecond}
                                />
                            </div>

                            <div className="relative mx-auto size-36">
                                <svg
                                    viewBox="0 0 120 120"
                                    className="size-full -rotate-90"
                                >
                                    <circle
                                        cx="60"
                                        cy="60"
                                        r={RADIUS}
                                        fill="none"
                                        strokeWidth="10"
                                        className="stroke-ink/10 dark:stroke-white/10"
                                    />
                                    <circle
                                        cx="60"
                                        cy="60"
                                        r={RADIUS}
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="10"
                                        strokeLinecap="round"
                                        strokeDasharray={`${(CIRCUMFERENCE * score) / 100} ${CIRCUMFERENCE}`}
                                        className={`transition-[stroke-dasharray,color] duration-500 ease-out ${ringColor}`}
                                    />
                                </svg>
                                <div className="absolute inset-0 flex flex-col items-center justify-center">
                                    <span className="font-display text-3xl font-extrabold tabular-nums">
                                        {Math.round(score)}%
                                    </span>
                                    <span className="text-xs text-ink/60 dark:text-white/60">
                                        combinado
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div
                            aria-live="polite"
                            className="mt-6 flex items-start gap-3 rounded-2xl bg-ink/5 p-4 dark:bg-white/5"
                        >
                            <Icon className="mt-0.5 size-5 shrink-0" />
                            <div>
                                <p className="font-semibold">{verdict.title}</p>
                                <p className="text-sm text-ink/65 dark:text-white/65">
                                    {AGREEMENT_NOTES[agreement]}
                                </p>
                            </div>
                        </div>

                        <div className="mt-5 flex flex-wrap gap-2">
                            {PRESETS.map((preset) => (
                                <button
                                    key={preset.label}
                                    type="button"
                                    onClick={() => {
                                        setFirst(preset.first);
                                        setSecond(preset.second);
                                    }}
                                    className="cursor-pointer rounded-full border border-ink/15 px-3.5 py-1.5 text-sm font-medium transition-colors hover:bg-ink hover:text-paper focus-visible:ring-2 focus-visible:ring-trace-human focus-visible:outline-none dark:border-white/20 dark:hover:bg-paper dark:hover:text-ink"
                                >
                                    {preset.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </Reveal>
            </div>
        </section>
    );
}
