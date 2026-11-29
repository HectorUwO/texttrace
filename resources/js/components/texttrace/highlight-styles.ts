import type { Level } from '@/lib/texttrace/verdict';

export const HIGHLIGHT_STYLES: Record<Level, string> = {
    high: 'bg-orange-200/70 underline decoration-orange-600 decoration-2 underline-offset-4 dark:bg-orange-500/30 dark:decoration-orange-400',
    medium: 'bg-amber-100 underline decoration-amber-500 decoration-dashed decoration-2 underline-offset-4 dark:bg-amber-400/15',
    low: '',
};

export const LEVEL_LABELS: Record<Level, string> = {
    high: 'Probable IA',
    medium: 'Dudosa',
    low: 'Sin señales',
};

export const LEVEL_COLORS: Record<Level, string> = {
    high: 'text-orange-600 dark:text-orange-400',
    medium: 'text-amber-600 dark:text-amber-400',
    low: 'text-teal-600 dark:text-teal-400',
};
