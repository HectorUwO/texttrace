import { LEVEL_LABELS } from '@/components/texttrace/highlight-styles';
import { cssVars } from '@/components/texttrace/motion';
import type { AnalysisResult, SentenceResult } from '@/lib/texttrace/types';
import { levelFor, segmentText } from '@/lib/texttrace/verdict';

/** Lo que dijo cada detector sobre la frase, para verlo al pasar el cursor. */
function detectorNote(sentence: SentenceResult): string | undefined {
    const parts = [
        typeof sentence.a === 'number'
            ? `Detector A: ${Math.round(sentence.a)} %`
            : null,
        typeof sentence.b === 'number'
            ? `Detector B: ${Math.round(sentence.b)} %`
            : null,
    ].filter((part) => part !== null);

    return parts.length > 0 ? parts.join(', ') : undefined;
}

export default function HighlightedText({
    text,
    result,
}: {
    text: string;
    result: AnalysisResult;
}) {
    let marked = 0;

    return (
        <div
            tabIndex={0}
            role="region"
            aria-label="Texto analizado con frases marcadas"
            className="h-full overflow-y-auto px-5 py-4 text-base leading-8 whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-inset"
        >
            {segmentText(text, result.sentences).map((segment, index) => {
                if (!segment.sentence) {
                    return <span key={index}>{segment.text}</span>;
                }

                const level = levelFor(segment.sentence.aiProbability);

                if (level === 'low') {
                    return <span key={index}>{segment.text}</span>;
                }

                const percent = Math.round(segment.sentence.aiProbability);
                // Los trazos aparecen uno tras otro, sin alargar la espera.
                const delay = Math.min(marked++ * 110, 1800);

                return (
                    <mark
                        key={index}
                        title={detectorNote(segment.sentence)}
                        className={`tt-mark tt-mark-${level}`}
                        style={cssVars({ '--tt-delay': `${delay}ms` })}
                    >
                        {segment.text}
                        <sup className="ml-0.5 text-[10px] font-semibold">
                            <span className="sr-only">
                                {LEVEL_LABELS[level]}:{' '}
                            </span>
                            {percent}%
                        </sup>
                    </mark>
                );
            })}
        </div>
    );
}
