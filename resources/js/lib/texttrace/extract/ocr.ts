import { abortable } from '@/lib/texttrace/extract/abortable';
import { joinLines, normalizeText } from '@/lib/texttrace/text';
import { ExtractionError } from '@/lib/texttrace/types';

export type OcrReading = {
    text: string;
    /**
     * ai: lo transcribió el modelo del servicio. local: lo leyó el OCR del
     * navegador porque el servicio no estaba disponible.
     */
    engine: 'ai' | 'local';
    /** Confianza de 0 a 100 del OCR local; el modelo no reporta ninguna. */
    confidence: number | null;
};

export type OcrReader = {
    read: (image: Blob | HTMLCanvasElement) => Promise<OcrReading>;
    close: () => Promise<void>;
};

const REMOTE_TIMEOUT_MS = 90_000;
const REMOTE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

function reflow(text: string): string {
    return text
        .split(/\n{2,}/)
        .map((paragraph) =>
            paragraph.split('\n').filter(Boolean).reduce(joinLines, ''),
        )
        .map((paragraph) => paragraph.trim())
        .filter(Boolean)
        .join('\n\n');
}

function toBlob(image: Blob | HTMLCanvasElement): Promise<Blob | null> {
    if (image instanceof Blob) {
        return Promise.resolve(image);
    }

    return new Promise((resolve) => image.toBlob(resolve, 'image/jpeg', 0.92));
}

/** Pide la transcripción al servicio. Devuelve null si no pudo hacerla. */
async function transcribeRemotely(
    image: Blob | HTMLCanvasElement,
    signal: AbortSignal,
): Promise<string | null> {
    const baseUrl = import.meta.env.VITE_FASTAPI_URL;
    const blob = await toBlob(image);

    if (!baseUrl || !blob || !REMOTE_TYPES.includes(blob.type)) {
        return null;
    }

    const body = new FormData();
    body.append('file', blob, 'imagen');

    try {
        const response = await fetch(`${baseUrl}/transcribe/image`, {
            method: 'POST',
            body,
            signal: AbortSignal.any([
                signal,
                AbortSignal.timeout(REMOTE_TIMEOUT_MS),
            ]),
        });

        if (!response.ok) {
            return null;
        }

        const result = (await response.json()) as { text?: unknown };

        return typeof result.text === 'string' ? result.text : null;
    } catch (error) {
        if (signal.aborted) {
            throw error;
        }

        return null;
    }
}

type LocalWorker = {
    recognize: (
        image: Blob | HTMLCanvasElement,
    ) => Promise<{ data: { text: string; confidence: number } }>;
    terminate: () => Promise<unknown>;
};

/**
 * Lee el texto de imágenes. Primero pide la transcripción al servicio de
 * TextTrace, que usa un modelo de IA. Si el servicio no responde, lee la
 * imagen en el navegador con un lector local (español e inglés); en ese caso la
 * imagen no sale del equipo.
 */
export async function createOcrReader(
    signal: AbortSignal,
    onProgress: (ratio: number | null) => void,
): Promise<OcrReader> {
    let remoteAvailable = true;
    let localWorker: Promise<LocalWorker> | null = null;

    const startLocalWorker = async (): Promise<LocalWorker> => {
        const { createWorker } = await import('tesseract.js');

        return createWorker(['spa', 'eng'], undefined, {
            logger: (message) => {
                if (message.status === 'recognizing text') {
                    onProgress(message.progress);
                }
            },
            errorHandler: () => {},
        });
    };

    const close = async () => {
        await localWorker?.then((worker) => worker.terminate()).catch(() => {});
    };

    signal.addEventListener('abort', () => void close(), { once: true });

    const readLocally = async (
        image: Blob | HTMLCanvasElement,
    ): Promise<OcrReading> => {
        localWorker ??= startLocalWorker();

        const worker = await abortable(localWorker, signal).catch((error) => {
            if (signal.aborted) {
                throw error;
            }

            throw new ExtractionError(
                'No pude preparar la lectura de imágenes. Revisa tu conexión a internet e inténtalo de nuevo.',
            );
        });

        const { data } = await abortable(worker.recognize(image), signal);

        return {
            text: reflow(data.text),
            engine: 'local',
            confidence: data.confidence,
        };
    };

    return {
        read: async (image) => {
            if (remoteAvailable) {
                onProgress(null);

                const text = await transcribeRemotely(image, signal);

                if (text !== null) {
                    return {
                        text: normalizeText(text),
                        engine: 'ai',
                        confidence: null,
                    };
                }

                // No vale la pena reintentar con cada página del mismo archivo.
                remoteAvailable = false;
            }

            return readLocally(image);
        },
        close,
    };
}
