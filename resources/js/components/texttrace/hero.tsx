import { Link } from '@inertiajs/react';
import { RotateCw, ScanSearch, Sparkles } from 'lucide-react';
import {
    motion,
    useMotionTemplate,
    useMotionValue,
    useReducedMotion,
    useScroll,
    useSpring,
    useTransform,
} from 'motion/react';
import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { LEVEL_LABELS } from '@/components/texttrace/highlight-styles';
import { CountUp, cssVars, EASE_OUT } from '@/components/texttrace/motion';
import { Button } from '@/components/ui/button';
import { EXAMPLE_RESULT } from '@/lib/texttrace/example';
import { AGREEMENT_NOTES, levelFor, verdictFor } from '@/lib/texttrace/verdict';
import type { Level } from '@/lib/texttrace/verdict';

const HEADLINE = [
    { word: '¿Lo' },
    { word: 'escribió' },
    { word: 'una' },
    { word: 'persona', mark: 'tt-mark-human', delay: 950 },
    { word: 'o' },
    { word: 'una' },
    { word: 'IA?', mark: 'tt-mark-high', delay: 1350 },
];

const BAR_COLORS: Record<Level, string> = {
    high: 'bg-trace-ai',
    medium: 'bg-trace-doubt',
    low: 'bg-trace-human',
};

/** Los párrafos del ejemplo terminan después de estas frases. */
const PARAGRAPH_ENDS = [1, 3];
const FIRST_MARK_MS = 1500;
const MARK_STEP_MS = 750;

function SpecimenBody() {
    const { sentences, detectors, aiScore, agreement } = EXAMPLE_RESULT;
    const flagged = sentences.filter(
        (sentence) => levelFor(sentence.aiProbability) !== 'low',
    );
    const metersAt = (FIRST_MARK_MS + flagged.length * MARK_STEP_MS) / 1000;
    const verdict = verdictFor(aiScore, agreement);

    return (
        <>
            <p className="px-6 py-5 text-[0.95rem] leading-8 sm:text-base">
                {sentences.map((sentence, index) => {
                    const level = levelFor(sentence.aiProbability);
                    const order = flagged.indexOf(sentence);
                    const delay = FIRST_MARK_MS + order * MARK_STEP_MS;
                    const breakAfter = PARAGRAPH_ENDS.includes(index);

                    return (
                        <span key={sentence.text}>
                            {level === 'low' ? (
                                sentence.text
                            ) : (
                                <mark
                                    className={`tt-mark tt-mark-${level}`}
                                    style={cssVars({
                                        '--tt-delay': `${delay}ms`,
                                        '--tt-sweep': '900ms',
                                    })}
                                >
                                    {sentence.text}
                                    <motion.sup
                                        className="ml-0.5 text-[10px] font-semibold"
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        transition={{
                                            delay: delay / 1000 + 0.7,
                                        }}
                                    >
                                        <span className="sr-only">
                                            {LEVEL_LABELS[level]}:{' '}
                                        </span>
                                        {Math.round(sentence.aiProbability)}%
                                    </motion.sup>
                                </mark>
                            )}
                            {breakAfter ? <span className="block h-3" /> : ' '}
                        </span>
                    );
                })}
            </p>

            <div className="space-y-3 border-t border-ink/10 px-6 py-5 dark:border-white/10">
                {detectors.map((detector, index) => {
                    const score = detector.aiScore ?? 0;
                    const delay = metersAt + index * 0.25;

                    return (
                        <div
                            key={detector.id}
                            className="grid grid-cols-[5.5rem_1fr_3rem] items-center gap-3 text-sm"
                        >
                            <span className="font-semibold">
                                {detector.name}
                            </span>
                            <span className="h-2 overflow-hidden rounded-full bg-ink/10 dark:bg-white/10">
                                <motion.span
                                    className={`block h-full rounded-full ${BAR_COLORS[levelFor(score)]}`}
                                    initial={{ width: 0 }}
                                    animate={{ width: `${score}%` }}
                                    transition={{
                                        delay,
                                        duration: 1.1,
                                        ease: EASE_OUT,
                                    }}
                                />
                            </span>
                            <span className="text-right font-semibold">
                                <CountUp
                                    value={score}
                                    delay={delay}
                                    suffix="%"
                                />
                            </span>
                        </div>
                    );
                })}

                <motion.p
                    className="pt-1 text-sm"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: metersAt + 1.3, duration: 0.5 }}
                >
                    <strong className="font-semibold">{verdict.title}.</strong>{' '}
                    <span className="text-ink/65 dark:text-white/65">
                        {AGREEMENT_NOTES[agreement]}
                    </span>
                </motion.p>
            </div>
        </>
    );
}

function Specimen() {
    const [run, setRun] = useState(0);

    return (
        <div className="overflow-hidden rounded-[1.75rem] border border-ink/10 bg-white shadow-[0_45px_90px_-35px_rgb(14_31_28_/_0.5)] dark:border-white/10 dark:bg-neutral-900 dark:shadow-[0_45px_90px_-35px_rgb(0_0_0_/_0.9)]">
            <div className="flex items-center justify-between gap-3 border-b border-ink/10 px-6 py-3 text-sm dark:border-white/10">
                <span className="font-medium text-ink/65 dark:text-white/65">
                    Ejemplo con datos ficticios
                </span>
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setRun((current) => current + 1)}
                >
                    <RotateCw />
                    Repetir
                </Button>
            </div>
            <SpecimenBody key={run} />
        </div>
    );
}

export default function Hero() {
    const sectionRef = useRef<HTMLElement>(null);
    const reducedMotion = useReducedMotion();
    const { scrollYProgress } = useScroll({
        target: sectionRef,
        offset: ['start start', 'end start'],
    });
    const sheetY = useTransform(scrollYProgress, [0, 1], [0, 110]);
    const fieldY = useTransform(scrollYProgress, [0, 1], [0, -140]);
    const copyOpacity = useTransform(scrollYProgress, [0, 0.8], [1, 0.25]);

    // Posición del puntero dentro de la portada, de -0.5 a 0.5.
    const pointerX = useMotionValue(0);
    const pointerY = useMotionValue(0);
    const spring = { stiffness: 110, damping: 18, mass: 0.6 };
    const rotateY = useSpring(
        useTransform(pointerX, [-0.5, 0.5], [-8, 8]),
        spring,
    );
    const rotateX = useSpring(
        useTransform(pointerY, [-0.5, 0.5], [6, -6]),
        spring,
    );
    const lightX = useTransform(pointerX, (value) => (value + 0.5) * 100);
    const lightY = useTransform(pointerY, (value) => (value + 0.5) * 100);
    const spotlight = useMotionTemplate`radial-gradient(42rem circle at ${lightX}% ${lightY}%, rgb(11 143 127 / 0.16), transparent 65%)`;

    const followPointer = (event: PointerEvent<HTMLElement>) => {
        if (reducedMotion || event.pointerType === 'touch') {
            return;
        }

        const bounds = event.currentTarget.getBoundingClientRect();
        pointerX.set((event.clientX - bounds.left) / bounds.width - 0.5);
        pointerY.set((event.clientY - bounds.top) / bounds.height - 0.5);
    };

    const releasePointer = () => {
        pointerX.set(0);
        pointerY.set(0);
    };

    return (
        <section
            ref={sectionRef}
            onPointerMove={followPointer}
            onPointerLeave={releasePointer}
            className="relative isolate overflow-hidden"
        >
            <motion.div
                aria-hidden
                style={{ y: fieldY }}
                className="pointer-events-none absolute inset-x-0 -top-20 -bottom-40 -z-10"
            >
                <div className="tt-ruled absolute inset-0 text-ink dark:text-white" />
                <div className="tt-drift absolute -top-10 -left-32 size-[34rem] rounded-full bg-trace-human/20 blur-3xl dark:bg-trace-human/25" />
                <div className="tt-drift-slow absolute top-40 -right-40 size-[38rem] rounded-full bg-trace-ai/15 blur-3xl dark:bg-trace-ai/20" />
                <motion.div
                    className="absolute inset-0"
                    style={{ backgroundImage: spotlight }}
                />
            </motion.div>

            <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-14 pb-20 sm:px-6 sm:pt-20 lg:min-h-[calc(100svh-4rem)] lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:pb-28">
                <motion.div style={{ opacity: copyOpacity }}>
                    <h1 className="font-display text-[clamp(2.75rem,7.4vw,5.75rem)] leading-[0.95] font-extrabold tracking-[-0.035em] text-balance">
                        {HEADLINE.map((part, index) => (
                            <span
                                key={index}
                                className="-mb-[0.14em] inline-block overflow-hidden pb-[0.14em] align-bottom"
                            >
                                <motion.span
                                    className="inline-block"
                                    initial={{ y: '115%' }}
                                    animate={{ y: 0 }}
                                    transition={{
                                        delay: 0.1 + index * 0.07,
                                        duration: 0.8,
                                        ease: EASE_OUT,
                                    }}
                                >
                                    {part.mark ? (
                                        <span
                                            className={`tt-mark ${part.mark}`}
                                            style={cssVars({
                                                '--tt-delay': `${part.delay}ms`,
                                                '--tt-sweep': '800ms',
                                            })}
                                        >
                                            {part.word}
                                        </span>
                                    ) : (
                                        part.word
                                    )}
                                </motion.span>
                                {index < HEADLINE.length - 1 && ' '}
                            </span>
                        ))}
                    </h1>

                    <motion.div
                        className="mt-7 max-w-xl space-y-7"
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                            delay: 0.75,
                            duration: 0.7,
                            ease: EASE_OUT,
                        }}
                    >
                        <p className="text-lg leading-8 text-ink/70 sm:text-xl dark:text-white/70">
                            Pega un texto o sube un documento o una imagen.
                            TextTrace lo analiza con tres motores y te enseña
                            sus lecturas lado a lado, frase por frase.
                        </p>

                        <div className="flex flex-wrap gap-3">
                            <Button
                                size="lg"
                                asChild
                                className="h-12 rounded-full bg-ink px-6 text-base text-paper transition-transform hover:scale-[1.03] hover:bg-ink active:scale-[0.98] dark:bg-paper dark:text-ink dark:hover:bg-paper"
                            >
                                <Link href="/analizar">
                                    <ScanSearch />
                                    Analizar un texto
                                </Link>
                            </Button>
                            <Button
                                size="lg"
                                variant="outline"
                                asChild
                                className="h-12 rounded-full border-ink/20 bg-transparent px-6 text-base transition-transform hover:scale-[1.03] active:scale-[0.98] dark:border-white/20"
                            >
                                <Link href="/analizar?ejemplo=1">
                                    <Sparkles />
                                    Ver un ejemplo
                                </Link>
                            </Button>
                        </div>
                    </motion.div>
                </motion.div>

                <motion.div style={{ y: sheetY }}>
                    <motion.div
                        initial={{ opacity: 0, y: 60, rotate: 2.5 }}
                        animate={{ opacity: 1, y: 0, rotate: 0 }}
                        transition={{
                            delay: 0.5,
                            duration: 1,
                            ease: EASE_OUT,
                        }}
                    >
                        <motion.div
                            style={{
                                rotateX,
                                rotateY,
                                transformPerspective: 1400,
                            }}
                        >
                            <Specimen />
                        </motion.div>
                    </motion.div>
                </motion.div>
            </div>
        </section>
    );
}
