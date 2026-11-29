import { Head, Link } from '@inertiajs/react';
import { ScanSearch } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import Hero from '@/components/texttrace/hero';
import InfoSections from '@/components/texttrace/info-sections';
import {
    HowItWorks,
    TwoDetectors,
} from '@/components/texttrace/landing-sections';
import { Reveal } from '@/components/texttrace/motion';
import SiteFooter from '@/components/texttrace/site-footer';
import SiteHeader from '@/components/texttrace/site-header';
import { Button } from '@/components/ui/button';

export default function Home() {
    return (
        <MotionConfig reducedMotion="user">
            <Head title="Detector de texto con IA" />
            <div className="min-h-screen bg-paper text-ink dark:bg-night dark:text-neutral-100">
                <SiteHeader />

                <main>
                    <Hero />
                    <HowItWorks />
                    <TwoDetectors />
                    <InfoSections />

                    <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
                        <Reveal className="flex flex-col items-start gap-6 rounded-[1.75rem] bg-trace-human px-6 py-12 text-white sm:px-12 sm:py-16 lg:flex-row lg:items-center lg:justify-between">
                            <div className="max-w-xl space-y-3">
                                <h2 className="font-display text-4xl leading-[1.02] font-extrabold tracking-[-0.03em] text-balance sm:text-5xl">
                                    Pruébalo con tu propio texto
                                </h2>
                                <p className="text-lg text-white/85">
                                    Tres motores de análisis: dos detectores y
                                    un evaluador que también busca posibles
                                    fuentes.
                                </p>
                            </div>
                            <Button
                                size="lg"
                                asChild
                                className="h-14 rounded-full bg-white px-8 text-lg text-ink transition-transform hover:scale-[1.04] hover:bg-white active:scale-[0.98]"
                            >
                                <Link href="/analizar">
                                    <ScanSearch />
                                    Analizar un texto
                                </Link>
                            </Button>
                        </Reveal>
                    </section>
                </main>

                <SiteFooter />
            </div>
        </MotionConfig>
    );
}
