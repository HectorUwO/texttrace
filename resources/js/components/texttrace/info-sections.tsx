import {
    ChevronDown,
    FileText,
    FileType,
    ImageIcon,
    Presentation,
    TextCursorInput,
} from 'lucide-react';
import { motion } from 'motion/react';
import { EASE_OUT, Reveal } from '@/components/texttrace/motion';
import {
    MAX_CHARACTERS,
    MAX_FILE_MEGABYTES,
    MAX_OCR_PAGES,
    MIN_WORDS,
    RECOMMENDED_WORDS,
} from '@/lib/texttrace/limits';

const numbers = new Intl.NumberFormat('es-MX');

const formats = [
    {
        icon: TextCursorInput,
        title: 'Texto',
        description: 'Escrito, pegado o en un archivo .txt.',
    },
    {
        icon: FileText,
        title: 'Word (.docx)',
        description:
            'El cuerpo del documento. No incluye encabezados, notas al pie ni imágenes.',
    },
    {
        icon: Presentation,
        title: 'PowerPoint (.pptx)',
        description:
            'El texto de las diapositivas, en orden. No incluye las notas del orador.',
    },
    {
        icon: FileType,
        title: 'PDF',
        description: `Con texto seleccionable o escaneado (hasta ${MAX_OCR_PAGES} páginas escaneadas).`,
    },
    {
        icon: ImageIcon,
        title: 'Imágenes',
        description:
            'PNG, JPG o WEBP: capturas de pantalla, fotos de una hoja o de un cuaderno.',
    },
];

const questions = [
    {
        question: '¿A dónde se envía lo que subo?',
        answer: 'Los documentos (TXT, Word, PowerPoint y PDF con texto) se leen en tu navegador. Las imágenes, las páginas escaneadas y el texto que analizas se envían al servicio de TextTrace para procesarlos, y sus frases más distintivas se buscan en la web para revisar coincidencias. No subas textos confidenciales ni de otras personas sin su permiso.',
    },
    {
        question: '¿Cómo llega TextTrace a un resultado?',
        answer: 'Con tres motores de análisis: dos detectores que puntúan el texto por separado y un evaluador que lo describe y busca coincidencias. Se usan dos detectores porque fallan en casos distintos. Cuando los dos coinciden, la señal es más sólida; cuando se contradicen, el resultado da más peso al detector que mejor resistió los textos reescritos en las pruebas y la página avisa de la discrepancia.',
    },
    {
        question: '¿El resultado prueba que alguien usó IA?',
        answer: 'No. Cualquier detector puede equivocarse en ambos sentidos, y se equivocan más con textos cortos, traducidos o escritos en una segunda lengua. Úsalo como una señal para revisar con más cuidado y no como única base para acusar o calificar a alguien.',
    },
    {
        question: '¿Cuánto texto necesito?',
        answer: `Al menos ${MIN_WORDS} palabras y hasta ${numbers.format(MAX_CHARACTERS)} caracteres; con ${RECOMMENDED_WORDS} palabras o más el resultado es más confiable. En textos largos, el resultado se basa en una muestra del texto. Los archivos pueden pesar hasta ${MAX_FILE_MEGABYTES} MB.`,
    },
    {
        question: '¿Qué hago si el texto leído tiene errores?',
        answer: 'Corrígelo en el cuadro antes de analizar. Puede pasar con fotos borrosas, letra manuscrita difícil, tablas o páginas a varias columnas.',
    },
];

export default function InfoSections() {
    return (
        <div className="mx-auto max-w-6xl space-y-28 px-4 py-24 sm:px-6">
            <section id="formatos" className="scroll-mt-24 space-y-10">
                <Reveal>
                    <h2 className="font-display text-4xl leading-[1.02] font-extrabold tracking-[-0.03em] sm:text-5xl">
                        Qué puedes analizar
                    </h2>
                </Reveal>
                <motion.ul
                    className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
                    initial="hidden"
                    whileInView="shown"
                    viewport={{ once: true, margin: '0px 0px -12% 0px' }}
                    transition={{ staggerChildren: 0.08 }}
                >
                    {formats.map((format) => (
                        <motion.li
                            key={format.title}
                            variants={{
                                hidden: { opacity: 0, y: 36, rotate: -2 },
                                shown: {
                                    opacity: 1,
                                    y: 0,
                                    rotate: 0,
                                    transition: {
                                        duration: 0.7,
                                        ease: EASE_OUT,
                                    },
                                },
                            }}
                            whileHover={{ y: -8, rotate: 1 }}
                            className="group space-y-3 rounded-2xl border border-ink/10 bg-white p-5 dark:border-white/10 dark:bg-neutral-900"
                        >
                            <span className="flex size-11 items-center justify-center rounded-xl bg-trace-human/12 text-trace-human transition-colors duration-300 group-hover:bg-trace-human group-hover:text-white">
                                <format.icon className="size-5" />
                            </span>
                            <h3 className="font-display text-lg font-bold">
                                {format.title}
                            </h3>
                            <p className="text-sm leading-6 text-ink/70 dark:text-white/70">
                                {format.description}
                            </p>
                        </motion.li>
                    ))}
                </motion.ul>
            </section>

            <section
                id="preguntas"
                className="grid scroll-mt-24 gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16"
            >
                <Reveal className="lg:sticky lg:top-28 lg:self-start">
                    <h2 className="font-display text-4xl leading-[1.02] font-extrabold tracking-[-0.03em] text-balance sm:text-5xl">
                        Preguntas frecuentes
                    </h2>
                    <p className="mt-4 max-w-sm text-lg text-ink/70 dark:text-white/70">
                        Lo que conviene saber antes de confiar en un porcentaje.
                    </p>
                </Reveal>
                <Reveal
                    delay={0.1}
                    className="divide-y divide-ink/10 border-y border-ink/10 dark:divide-white/10 dark:border-white/10"
                >
                    {questions.map((item) => (
                        <details key={item.question} className="tt-faq group">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 font-display text-lg font-semibold transition-colors hover:text-trace-human focus-visible:text-trace-human focus-visible:outline-none sm:text-xl [&::-webkit-details-marker]:hidden">
                                {item.question}
                                <ChevronDown className="size-5 shrink-0 transition-transform duration-300 group-open:rotate-180" />
                            </summary>
                            <p className="max-w-2xl pb-6 text-base leading-7 text-ink/70 dark:text-white/70">
                                {item.answer}
                            </p>
                        </details>
                    ))}
                </Reveal>
            </section>
        </div>
    );
}
