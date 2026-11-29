export function normalizeText(text: string): string {
    return text
        .replace(/\r\n?/g, '\n')
        .replaceAll(String.fromCharCode(0xa0), ' ')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** Une dos líneas de un mismo párrafo, respetando las palabras cortadas. */
export function joinLines(previous: string, next: string): string {
    if (/\p{L}-$/u.test(previous) && /^\p{Ll}/u.test(next)) {
        return previous.slice(0, -1) + next;
    }

    return `${previous.trimEnd()} ${next.trimStart()}`;
}

const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

export function countWords(text: string): number {
    return text.match(WORD)?.length ?? 0;
}

/**
 * Deja solo las primeras `max` palabras. Si cabe una oración completa que
 * cubra al menos el 60 % del límite, corta ahí para no partir una idea.
 */
export function truncateWords(
    text: string,
    max: number,
): { text: string; total: number } {
    const words = [...text.matchAll(WORD)];

    if (words.length <= max) {
        return { text, total: words.length };
    }

    const last = words[max - 1];
    const cut = text.slice(0, (last.index ?? 0) + last[0].length);
    const sentenceEnd = Math.max(
        ...['. ', '.\n', '? ', '?\n', '! ', '!\n'].map((mark) =>
            cut.lastIndexOf(mark),
        ),
    );
    const limited =
        sentenceEnd > cut.length * 0.6 ? cut.slice(0, sentenceEnd + 1) : cut;

    return { text: limited.trim(), total: words.length };
}
