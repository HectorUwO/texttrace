import { strFromU8, unzipSync } from 'fflate';
import { ExtractionError } from '@/lib/texttrace/types';

const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const DRAWING_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const PRESENTATION_NS =
    'http://schemas.openxmlformats.org/presentationml/2006/main';
const RELATIONSHIPS_NS =
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** Límite de datos descomprimidos, para no agotar la memoria del navegador. */
const MAX_UNZIPPED_BYTES = 60 * 1024 * 1024;

/** Elementos que no aportan texto visible o que lo duplicarían. */
const SKIPPED_ELEMENTS = new Set(['Fallback', 'pPr', 'rPr', 'moveFrom']);

function readEntries(
    data: Uint8Array,
    isWanted: (name: string) => boolean,
): Record<string, string> {
    let totalBytes = 0;

    const entries = unzipSync(data, {
        filter: (file) => {
            if (!isWanted(file.name)) {
                return false;
            }

            totalBytes += file.originalSize;

            if (totalBytes > MAX_UNZIPPED_BYTES) {
                throw new ExtractionError(
                    'El documento es demasiado grande al descomprimirse.',
                );
            }

            return true;
        },
    });

    return Object.fromEntries(
        Object.entries(entries).map(([name, bytes]) => [
            name,
            strFromU8(bytes),
        ]),
    );
}

function parseXml(xml: string): Document {
    const document = new DOMParser().parseFromString(xml, 'application/xml');

    if (document.getElementsByTagName('parsererror').length > 0) {
        throw new ExtractionError('El documento está dañado y no pude leerlo.');
    }

    return document;
}

function collectText(node: Element, namespace: string, parts: string[]): void {
    for (const child of Array.from(node.children)) {
        const name = child.localName;
        const belongs = child.namespaceURI === namespace;

        // En presentaciones, los campos son números de diapositiva y fechas.
        const isSlideField = namespace === DRAWING_NS && name === 'fld';

        if (SKIPPED_ELEMENTS.has(name) || isSlideField) {
            continue;
        }

        if (belongs && name === 't') {
            parts.push(child.textContent ?? '');
        } else if (belongs && name === 'tab') {
            parts.push('\t');
        } else if (belongs && (name === 'br' || name === 'cr')) {
            parts.push('\n');
        } else {
            collectText(child, namespace, parts);

            if (belongs && name === 'p') {
                parts.push('\n');
            }
        }
    }
}

function xmlToText(xml: string, namespace: string): string {
    const parts: string[] = [];
    collectText(parseXml(xml).documentElement, namespace, parts);

    return parts.join('');
}

export function extractDocx(data: Uint8Array): string {
    const entries = readEntries(data, (name) => name === 'word/document.xml');
    const body = entries['word/document.xml'];

    if (!body) {
        throw new ExtractionError('El archivo no parece un documento DOCX.');
    }

    return xmlToText(body, WORD_NS);
}

/** Rutas de las diapositivas en el orden en que se presentan. */
function slideOrder(entries: Record<string, string>): string[] {
    const presentation = entries['ppt/presentation.xml'];
    const relationships = entries['ppt/_rels/presentation.xml.rels'];

    if (!presentation || !relationships) {
        return [];
    }

    const targets = new Map(
        Array.from(
            parseXml(relationships).getElementsByTagName('Relationship'),
        ).map((relationship) => {
            const target = relationship.getAttribute('Target') ?? '';

            return [
                relationship.getAttribute('Id'),
                target.startsWith('/') ? target.slice(1) : `ppt/${target}`,
            ];
        }),
    );

    return Array.from(
        parseXml(presentation).getElementsByTagNameNS(PRESENTATION_NS, 'sldId'),
    )
        .map((slide) =>
            targets.get(slide.getAttributeNS(RELATIONSHIPS_NS, 'id')),
        )
        .filter((path): path is string => !!path && path in entries);
}

export function extractPptx(data: Uint8Array): {
    text: string;
    slides: number;
} {
    const entries = readEntries(
        data,
        (name) =>
            name === 'ppt/presentation.xml' ||
            name === 'ppt/_rels/presentation.xml.rels' ||
            /^ppt\/slides\/slide\d+\.xml$/.test(name),
    );
    const slides = slideOrder(entries);

    if (slides.length === 0) {
        throw new ExtractionError(
            'El archivo no parece una presentación PPTX con diapositivas.',
        );
    }

    return {
        text: slides
            .map((path) => xmlToText(entries[path], DRAWING_NS).trim())
            .filter(Boolean)
            .join('\n\n'),
        slides: slides.length,
    };
}
