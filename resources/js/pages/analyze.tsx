import { Head } from '@inertiajs/react';
import { motion, MotionConfig } from 'motion/react';
import { useEffect, useRef } from 'react';
import AssessmentPanel from '@/components/texttrace/assessment-panel';
import Composer from '@/components/texttrace/composer';
import { EASE_OUT } from '@/components/texttrace/motion';
import ResultsPanel from '@/components/texttrace/results-panel';
import SiteFooter from '@/components/texttrace/site-footer';
import SiteHeader from '@/components/texttrace/site-header';
import { useTextAnalyzer } from '@/hooks/use-text-analyzer';

export default function Analyze({ example = false }: { example?: boolean }) {
    const analyzer = useTextAnalyzer({ startWithExample: example });
    const resultsRef = useRef<HTMLDivElement>(null);
    const { status } = analyzer.analysis;

    // En pantallas pequeñas el resultado queda debajo del texto.
    useEffect(() => {
        if (status === 'analyzing' || status === 'error') {
            resultsRef.current?.scrollIntoView({
                behavior: 'smooth',
                block: 'nearest',
            });
        }
    }, [status]);

    return (
        <MotionConfig reducedMotion="user">
            <Head title="Analizar un texto" />
            <div className="min-h-screen overflow-x-clip bg-paper text-ink dark:bg-night dark:text-neutral-100">
                <SiteHeader />

                <main className="mx-auto max-w-6xl space-y-8 px-4 pt-10 pb-24 sm:px-6 sm:pt-14">
                    <motion.div
                        className="relative z-10 max-w-2xl space-y-3"
                        initial={{ opacity: 0, y: 24 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.7, ease: EASE_OUT }}
                    >
                        <h1 className="font-display text-4xl leading-[1.02] font-extrabold tracking-[-0.03em] sm:text-5xl">
                            Analiza tu texto
                        </h1>
                        <p className="text-lg text-ink/70 dark:text-white/70">
                            Pega un texto o sube un documento o una imagen.
                            Verás lo que dice cada detector y una evaluación que
                            describe el texto y busca indicios de plagio.
                        </p>
                    </motion.div>

                    <motion.div
                        className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-stretch"
                        initial={{ opacity: 0, y: 32 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                            delay: 0.12,
                            duration: 0.75,
                            ease: EASE_OUT,
                        }}
                    >
                        <Composer analyzer={analyzer} />
                        <div
                            ref={resultsRef}
                            className="relative scroll-mb-4 lg:sticky lg:top-20 lg:self-start"
                        >
                            <ResultsPanel analyzer={analyzer} />
                        </div>
                    </motion.div>

                    <AssessmentPanel analyzer={analyzer} />
                </main>

                <SiteFooter />
            </div>
        </MotionConfig>
    );
}
