import {
    FileText,
    ImageIcon,
    Pencil,
    ScanSearch,
    Sparkles,
    Trash2,
    TriangleAlert,
    Upload,
    X,
} from 'lucide-react';
import {
    motion,
    useMotionTemplate,
    useReducedMotion,
    useSpring,
    useTransform,
} from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { ClipboardEvent, DragEvent } from 'react';
import HighlightedText from '@/components/texttrace/highlighted-text';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { TextAnalyzer } from '@/hooks/use-text-analyzer';
import {
    ACCEPTED_FILES,
    MAX_CHARACTERS,
    MAX_FILE_MEGABYTES,
    MIN_WORDS,
    RECOMMENDED_WORDS,
} from '@/lib/texttrace/limits';
import { countWords } from '@/lib/texttrace/text';

const numbers = new Intl.NumberFormat('es-MX');

const hasFiles = (event: { dataTransfer: DataTransfer | null }) =>
    !!event.dataTransfer?.types.includes('Files');

export default function Composer({ analyzer }: { analyzer: TextAnalyzer }) {
    const { text, source, extraction, fileError, analysis, canAnalyze } =
        analyzer;
    const inputRef = useRef<HTMLInputElement>(null);
    const [dragDepth, setDragDepth] = useState(0);
    const [isHovered, setIsHovered] = useState(false);
    const [isFocused, setIsFocused] = useState(false);
    const reducedMotion = useReducedMotion();

    // Luz alrededor del cuadro: sube al pasar el cursor y al escribir, y con
    // cada letra da un destello que se apaga solo.
    const isWriting = isFocused && analysis.status !== 'done';
    const restingGlow = isWriting ? 0.7 : isHovered ? 0.45 : 0.12;
    const glow = useSpring(restingGlow, { stiffness: 70, damping: 16 });
    const glowScale = useTransform(glow, [0, 1], [0.9, 1.1]);
    const ringAlpha = useTransform(glow, [0, 1], [0, 0.55]);
    const haloAlpha = useTransform(glow, [0, 1], [0.05, 0.6]);
    const cardGlow = useMotionTemplate`0 0 0 2px rgb(11 143 127 / ${ringAlpha}), 0 24px 90px -18px rgb(11 143 127 / ${haloAlpha})`;

    useEffect(() => {
        glow.set(restingGlow);
    }, [glow, restingGlow]);

    const flashGlow = () => {
        if (!reducedMotion) {
            glow.jump(1);
            glow.set(restingGlow);
        }
    };

    // Si el archivo cae fuera del cuadro, el navegador no debe abrirlo.
    useEffect(() => {
        const keepPage = (event: globalThis.DragEvent) => {
            if (hasFiles(event)) {
                event.preventDefault();
            }
        };

        window.addEventListener('dragover', keepPage);
        window.addEventListener('drop', keepPage);

        return () => {
            window.removeEventListener('dragover', keepPage);
            window.removeEventListener('drop', keepPage);
        };
    }, []);

    const isReviewing = analysis.status === 'done';
    const isExample = isReviewing && !!analysis.draftBeforeExample;
    const characters = text.length;
    const excess = characters - MAX_CHARACTERS;
    const words = countWords(text);
    const missing = MIN_WORDS - words;

    const openFilePicker = () => inputRef.current?.click();

    const handleDrop = (event: DragEvent) => {
        if (!hasFiles(event)) {
            return;
        }

        event.preventDefault();
        setDragDepth(0);

        const file = event.dataTransfer.files[0];

        if (file) {
            void analyzer.loadFile(file);
        }
    };

    const handlePaste = (event: ClipboardEvent) => {
        const file = event.clipboardData.files[0];

        // Word copia texto e imagen a la vez: en ese caso gana el texto.
        if (file && !event.clipboardData.getData('text/plain')) {
            event.preventDefault();
            void analyzer.loadFile(file);
        }
    };

    return (
        <div
            className="relative isolate h-full"
            onPointerEnter={() => setIsHovered(true)}
            onPointerLeave={() => setIsHovered(false)}
        >
            {/* La luz se sale del cuadro para alumbrar la página. */}
            <motion.div
                aria-hidden
                style={{ opacity: glow, scale: glowScale }}
                className="pointer-events-none absolute -inset-x-24 -inset-y-20 -z-10 blur-3xl"
            >
                <div className="absolute inset-y-0 left-0 w-2/3 rounded-full bg-trace-human/45" />
                <div className="absolute inset-y-10 right-0 w-1/2 rounded-full bg-trace-ai/30" />
            </motion.div>
            <motion.div
                aria-hidden
                style={{ boxShadow: cardGlow }}
                className="pointer-events-none absolute inset-0 -z-10 rounded-2xl"
            />
            <section
                aria-label="Texto a analizar"
                className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white transition-colors duration-300 focus-within:border-trace-human dark:border-neutral-800 dark:bg-neutral-900 dark:focus-within:border-trace-human"
                onDragEnter={(event) => {
                    if (hasFiles(event)) {
                        setDragDepth((depth) => depth + 1);
                    }
                }}
                onDragLeave={(event) => {
                    if (hasFiles(event)) {
                        setDragDepth((depth) => Math.max(0, depth - 1));
                    }
                }}
                onDrop={handleDrop}
            >
                <input
                    ref={inputRef}
                    type="file"
                    accept={ACCEPTED_FILES}
                    className="hidden"
                    data-testid="file-input"
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';

                        if (file) {
                            void analyzer.loadFile(file);
                        }
                    }}
                />

                {source && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-neutral-200 bg-neutral-50 px-5 py-2.5 text-sm dark:border-neutral-800 dark:bg-neutral-950/40">
                        {source.kind === 'image' ? (
                            <ImageIcon className="size-4 text-teal-600 dark:text-teal-400" />
                        ) : (
                            <FileText className="size-4 text-teal-600 dark:text-teal-400" />
                        )}
                        <span className="max-w-full truncate font-medium">
                            {source.fileName}
                        </span>
                        <span className="text-neutral-500 dark:text-neutral-400">
                            {source.detail}
                        </span>
                    </div>
                )}

                {source?.warnings.map((warning) => (
                    <p
                        key={warning}
                        className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                    >
                        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                        {warning}
                    </p>
                ))}

                {/* Crece para igualar la altura del panel de resultados. */}
                <div className="relative min-h-[22rem] flex-1 sm:min-h-[26rem]">
                    {analysis.status === 'done' ? (
                        <div className="absolute inset-0">
                            <HighlightedText
                                text={text}
                                result={analysis.result}
                            />
                        </div>
                    ) : (
                        <textarea
                            value={text}
                            onChange={(event) => {
                                analyzer.setText(event.target.value);
                                flashGlow();
                            }}
                            onFocus={() => setIsFocused(true)}
                            onBlur={() => setIsFocused(false)}
                            onPaste={handlePaste}
                            onKeyDown={(event) => {
                                if (
                                    event.key === 'Enter' &&
                                    (event.ctrlKey || event.metaKey)
                                ) {
                                    event.preventDefault();
                                    void analyzer.analyze();
                                }
                            }}
                            disabled={!!extraction}
                            aria-label="Escribe o pega el texto que quieres analizar"
                            placeholder="Escribe o pega aquí tu texto. También puedes arrastrar un documento o una imagen, o pegar una captura con Ctrl + V."
                            className="absolute inset-0 size-full resize-none bg-transparent px-5 py-4 text-base leading-7 outline-none placeholder:text-neutral-400 dark:placeholder:text-neutral-500"
                        />
                    )}

                    {!text && !extraction && (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 p-5">
                            <div className="pointer-events-auto flex flex-wrap justify-center gap-2">
                                <Button
                                    variant="outline"
                                    size="lg"
                                    onClick={openFilePicker}
                                >
                                    <Upload />
                                    Subir documento o imagen
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="lg"
                                    onClick={analyzer.showExample}
                                >
                                    <Sparkles />
                                    Ver un ejemplo
                                </Button>
                            </div>
                            <p className="text-center text-xs text-neutral-500 dark:text-neutral-400">
                                DOCX, PPTX, PDF, TXT, PNG, JPG o WEBP · máximo{' '}
                                {MAX_FILE_MEGABYTES} MB
                            </p>
                        </div>
                    )}

                    {extraction && (
                        <div
                            role="status"
                            className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-white/95 p-6 text-center dark:bg-neutral-900/95"
                        >
                            <Spinner className="size-7 text-teal-600 dark:text-teal-400" />
                            <div className="max-w-full space-y-1">
                                <p className="truncate font-medium">
                                    {extraction.fileName}
                                </p>
                                <p className="text-sm text-neutral-500 dark:text-neutral-400">
                                    {extraction.stage}
                                </p>
                            </div>
                            {extraction.ratio !== null && (
                                <progress
                                    value={extraction.ratio}
                                    max={1}
                                    aria-label="Avance de la lectura"
                                    className="h-1.5 w-56 accent-teal-600"
                                />
                            )}
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={analyzer.cancelExtraction}
                            >
                                <X />
                                Cancelar
                            </Button>
                        </div>
                    )}
                </div>

                {fileError && (
                    <p
                        role="alert"
                        className="flex items-start gap-2 border-t border-red-200 bg-red-50 px-5 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                    >
                        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                        {fileError}
                    </p>
                )}

                <div className="flex flex-col gap-3 border-t border-neutral-200 px-5 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800">
                    <div className="text-sm">
                        <p className="text-neutral-600 tabular-nums dark:text-neutral-300">
                            {numbers.format(countWords(text))} palabras ·{' '}
                            <span
                                className={
                                    excess > 0
                                        ? 'font-semibold text-red-600 dark:text-red-400'
                                        : ''
                                }
                            >
                                {numbers.format(characters)} /{' '}
                                {numbers.format(MAX_CHARACTERS)} caracteres
                            </span>
                        </p>
                        {isReviewing ? null : excess > 0 ? (
                            <p className="text-red-600 dark:text-red-400">
                                Sobran {numbers.format(excess)}.{' '}
                                <button
                                    type="button"
                                    className="cursor-pointer font-semibold underline underline-offset-2"
                                    onClick={() =>
                                        analyzer.setText(
                                            text.slice(0, MAX_CHARACTERS),
                                        )
                                    }
                                >
                                    Recortar al límite
                                </button>
                            </p>
                        ) : (
                            <p className="text-neutral-500 dark:text-neutral-400">
                                {missing > 0
                                    ? `Faltan ${numbers.format(missing)} palabras para poder analizar (mínimo ${MIN_WORDS}).`
                                    : words < RECOMMENDED_WORDS
                                      ? `Se puede analizar; con ${RECOMMENDED_WORDS} palabras o más el resultado es más confiable.`
                                      : 'Longitud suficiente para analizar.'}
                            </p>
                        )}
                    </div>

                    {isReviewing ? (
                        <Button
                            variant="outline"
                            size="lg"
                            onClick={analyzer.edit}
                        >
                            <Pencil />
                            {isExample ? 'Salir del ejemplo' : 'Editar texto'}
                        </Button>
                    ) : (
                        <div className="flex items-center gap-2">
                            {text && (
                                <>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        onClick={analyzer.clear}
                                        aria-label="Borrar el texto"
                                        title="Borrar el texto"
                                    >
                                        <Trash2 />
                                    </Button>
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        onClick={openFilePicker}
                                        disabled={!!extraction}
                                        aria-label="Subir otro archivo"
                                        title="Subir otro archivo"
                                    >
                                        <Upload />
                                    </Button>
                                </>
                            )}
                            <Button
                                size="lg"
                                onClick={() => void analyzer.analyze()}
                                disabled={!canAnalyze}
                                className="flex-1 bg-teal-700 text-white hover:bg-teal-800 sm:flex-none dark:bg-teal-400 dark:text-teal-950 dark:hover:bg-teal-300"
                            >
                                {analysis.status === 'analyzing' ? (
                                    <Spinner />
                                ) : (
                                    <ScanSearch />
                                )}
                                Analizar texto
                            </Button>
                        </div>
                    )}
                </div>

                {dragDepth > 0 && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-teal-500 bg-teal-50/95 font-semibold text-teal-800 dark:bg-teal-950/95 dark:text-teal-200">
                        <Upload className="size-8" />
                        Suelta el archivo para leer su texto
                    </div>
                )}
            </section>
        </div>
    );
}
