import type { ExtractionResult } from '@/lib/texttrace/types';

const TIMEOUT_MS = 30_000;

/**
 * Pide al servicio el informe firmado en PDF y lo descarga. El servicio lo
 * arma con los resultados que él mismo guardó al analizar el texto, así que
 * el texto debe ser exactamente el que se analizó.
 */
export async function downloadPdfReport(
    text: string,
    source: ExtractionResult | null,
): Promise<void> {
    const baseUrl = import.meta.env.VITE_FASTAPI_URL;

    if (!baseUrl) {
        throw new Error('El servicio no está configurado.');
    }

    const response = await fetch(`${baseUrl}/report/pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            text,
            source: source && {
                file_name: source.fileName,
                kind: source.kind,
                detail: source.detail,
            },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok) {
        throw new Error(
            `El servicio respondió con el error ${response.status}.`,
        );
    }

    const folio = response.headers.get('X-Report-Folio');
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = folio
        ? `texttrace-informe-${folio}.pdf`
        : 'texttrace-informe.pdf';
    link.click();
    URL.revokeObjectURL(url);
}
