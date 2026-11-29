import type { AnalysisResult } from '@/lib/texttrace/types';

/** Datos inventados para mostrar cómo se verá un resultado. */
const sentences = [
    {
        text: 'Ayer llegué tarde a la biblioteca porque el camión se quedó parado en la avenida casi media hora.',
        aiProbability: 8,
    },
    {
        text: 'Aun así alcancé a revisar los dos libros que me faltaban para el ensayo.',
        aiProbability: 14,
    },
    {
        text: 'En la actualidad, la lectura desempeña un papel fundamental en el desarrollo integral de las personas.',
        aiProbability: 91,
    },
    {
        text: 'Además, fomenta el pensamiento crítico, amplía el vocabulario y potencia la creatividad.',
        aiProbability: 86,
    },
    {
        text: 'Mi abuela siempre decía que uno se nota cuando lee, aunque nunca me explicó en qué.',
        aiProbability: 6,
    },
    {
        text: 'Por todo ello, resulta esencial promover hábitos lectores desde edades tempranas.',
        aiProbability: 58,
    },
];

export const EXAMPLE_TEXT = [
    sentences.slice(0, 2),
    sentences.slice(2, 4),
    sentences.slice(4),
]
    .map((group) => group.map((sentence) => sentence.text).join(' '))
    .join('\n\n');

export const EXAMPLE_RESULT: AnalysisResult = {
    aiScore: 47,
    sentences,
    detectors: [
        {
            id: 'a',
            name: 'Detector A',
            status: 'ok',
            aiScore: 52,
            label: 'Mixto',
            detail: null,
        },
        {
            id: 'b',
            name: 'Detector B',
            status: 'ok',
            aiScore: 42,
            label: 'Mixto',
            detail: null,
        },
    ],
    agreement: 'agree',
    mixed: false,
    sampled: false,
    mock: false,
};
