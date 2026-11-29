import { MAX_FILE_MEGABYTES } from '@/lib/texttrace/limits';
import { normalizeText } from '@/lib/texttrace/text';
import { ExtractionError } from '@/lib/texttrace/types';
import type {
    ExtractionOptions,
    ExtractionResult,
    SourceKind,
} from '@/lib/texttrace/types';

const KINDS_BY_EXTENSION: Record<string, SourceKind> = {
    txt: 'txt',
    docx: 'docx',
    pptx: 'pptx',
    pdf: 'pdf',
    png: 'image',
    jpg: 'image',
    jpeg: 'image',
    webp: 'image',
};

function detectKind(file: File): SourceKind {
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';

    if (extension === 'doc' || extension === 'ppt') {
        throw new ExtractionError(
            `El formato .${extension} es antiguo. Guarda el archivo como .${extension}x y vuelve a subirlo.`,
        );
    }

    const kind = KINDS_BY_EXTENSION[extension];

    if (!kind) {
        throw new ExtractionError(
            'Ese formato no está disponible. Usa TXT, DOCX, PPTX, PDF, PNG, JPG o WEBP.',
        );
    }

    return kind;
}

/** Los TXT creados en Windows no siempre vienen en UTF-8. */
function decodePlainText(buffer: ArrayBuffer): string {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
        return new TextDecoder('windows-1252').decode(buffer);
    }
}

async function readByKind(
    file: File,
    kind: SourceKind,
    options: ExtractionOptions,
): Promise<Pick<ExtractionResult, 'text' | 'detail' | 'warnings'>> {
    // Cada lector se descarga solo cuando hace falta.
    switch (kind) {
        case 'txt':
            return {
                text: decodePlainText(await file.arrayBuffer()),
                detail: 'Texto plano',
                warnings: [],
            };
        case 'docx': {
            const { extractDocx } = await import('./office');

            return {
                text: extractDocx(new Uint8Array(await file.arrayBuffer())),
                detail: 'Documento de Word',
                warnings: [],
            };
        }

        case 'pptx': {
            const { extractPptx } = await import('./office');
            const { text, slides } = extractPptx(
                new Uint8Array(await file.arrayBuffer()),
            );

            return {
                text,
                detail:
                    slides === 1 ? '1 diapositiva' : `${slides} diapositivas`,
                warnings: [],
            };
        }

        case 'pdf': {
            const { extractPdf } = await import('./pdf');

            return extractPdf(
                new Uint8Array(await file.arrayBuffer()),
                options,
            );
        }

        case 'image': {
            const { createOcrReader } = await import('./ocr');
            const stage = 'Leyendo el texto de la imagen';
            options.onProgress({ stage, ratio: null });

            const ocr = await createOcrReader(options.signal, (ratio) =>
                options.onProgress({ stage, ratio }),
            );

            try {
                const { text, engine, confidence } = await ocr.read(file);

                if (engine === 'ai') {
                    return {
                        text,
                        detail: 'Transcrita con IA',
                        warnings: [],
                    };
                }

                return {
                    text,
                    detail: `OCR local con ${Math.round(confidence ?? 0)} % de confianza`,
                    warnings:
                        (confidence ?? 0) < 75
                            ? [
                                  'La imagen se leyó con poca claridad. Revisa el texto antes de analizarlo.',
                              ]
                            : [],
                };
            } finally {
                await ocr.close();
            }
        }
    }
}

export async function extractText(
    file: File,
    options: ExtractionOptions,
): Promise<ExtractionResult> {
    const kind = detectKind(file);

    if (file.size > MAX_FILE_MEGABYTES * 1024 * 1024) {
        throw new ExtractionError(
            `El archivo pesa más de ${MAX_FILE_MEGABYTES} MB.`,
        );
    }

    try {
        const content = await readByKind(file, kind, options);
        const text = normalizeText(content.text);

        if (!text) {
            throw new ExtractionError('No encontré texto en este archivo.');
        }

        return { ...content, text, kind, fileName: file.name };
    } catch (error) {
        if (error instanceof ExtractionError || options.signal.aborted) {
            throw error;
        }

        console.error(error);

        throw new ExtractionError(
            'No pude leer el archivo. Puede estar dañado o protegido.',
        );
    }
}
