import type { PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { MAX_OCR_PAGES } from '@/lib/texttrace/limits';
import { joinLines } from '@/lib/texttrace/text';
import { ExtractionError } from '@/lib/texttrace/types';
import type { ExtractionOptions } from '@/lib/texttrace/types';
import { abortable } from './abortable';
import { createOcrReader } from './ocr';
import type { OcrReader } from './ocr';

/** Con menos caracteres que esto, la página se trata como escaneada. */
const MIN_PAGE_CHARACTERS = 20;

async function readPageText(page: PDFPageProxy): Promise<string> {
    const { items } = await page.getTextContent();
    const paragraphs: string[] = [];
    let current = '';
    let lineEnded = false;
    let lastY = 0;

    for (const item of items) {
        if (!('str' in item)) {
            continue;
        }

        if (item.str) {
            const y = item.transform[5];

            if (lineEnded) {
                const gap = lastY - y;
                // Un salto grande, o hacia arriba, abre otro párrafo.
                const isNewParagraph = gap < 0 || gap > item.height * 1.8;

                if (isNewParagraph) {
                    paragraphs.push(current);
                    current = item.str;
                } else {
                    current = joinLines(current, item.str);
                }

                lineEnded = false;
            } else {
                current += item.str;
            }

            lastY = y;
        }

        lineEnded ||= item.hasEOL;
    }

    paragraphs.push(current);

    return paragraphs
        .map((paragraph) => paragraph.trim())
        .filter(Boolean)
        .join('\n\n');
}

async function renderPage(page: PDFPageProxy): Promise<HTMLCanvasElement> {
    const size = page.getViewport({ scale: 1 });
    const scale = Math.min(2.5, 2600 / Math.max(size.width, size.height));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);

    await page.render({ canvas, viewport }).promise;

    return canvas;
}

export async function extractPdf(
    data: Uint8Array,
    { signal, onProgress }: ExtractionOptions,
): Promise<{ text: string; detail: string; warnings: string[] }> {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

    const assets = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}`;
    const loadingTask = pdfjs.getDocument({
        data,
        cMapUrl: `${assets}/cmaps/`,
        standardFontDataUrl: `${assets}/standard_fonts/`,
        wasmUrl: `${assets}/wasm/`,
    });

    let ocr: OcrReader | null = null;

    try {
        const pdf = await abortable(loadingTask.promise, signal);
        const pages: string[] = [];
        let scannedPages = 0;
        let skippedPages = 0;

        for (let number = 1; number <= pdf.numPages; number++) {
            const stage = `Leyendo página ${number} de ${pdf.numPages}`;
            const ratio = (number - 1) / pdf.numPages;
            onProgress({ stage, ratio });

            const page = await abortable(pdf.getPage(number), signal);
            let text = await abortable(readPageText(page), signal);

            if (text.length < MIN_PAGE_CHARACTERS) {
                if (scannedPages < MAX_OCR_PAGES) {
                    scannedPages++;
                    onProgress({ stage: `${stage} con OCR`, ratio });
                    ocr ??= await createOcrReader(signal, () => {});

                    const canvas = await abortable(renderPage(page), signal);
                    const reading = await ocr.read(canvas);
                    text =
                        reading.text.length > text.length ? reading.text : text;
                } else {
                    skippedPages++;
                }
            }

            pages.push(text);
        }

        const warnings: string[] = [];

        if (scannedPages > 0) {
            warnings.push(
                'Algunas páginas se leyeron con OCR. Revisa el texto antes de analizarlo.',
            );
        }

        if (skippedPages > 0) {
            warnings.push(
                `Quedaron ${skippedPages} páginas escaneadas sin leer (el límite de OCR es ${MAX_OCR_PAGES}).`,
            );
        }

        return {
            text: pages.filter(Boolean).join('\n\n'),
            detail: pdf.numPages === 1 ? '1 página' : `${pdf.numPages} páginas`,
            warnings,
        };
    } catch (error) {
        if (error instanceof Error && error.name === 'PasswordException') {
            throw new ExtractionError(
                'El PDF está protegido con contraseña. Quita la protección y vuelve a subirlo.',
            );
        }

        throw error;
    } finally {
        await ocr?.close();
        await loadingTask.destroy();
    }
}
