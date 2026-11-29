import { animate, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';

export const EASE_OUT = [0.2, 0.7, 0.2, 1] as const;

/** Variables CSS con tipos, para los retrasos de los trazos de marcador. */
export function cssVars(values: Record<`--${string}`, string>): CSSProperties {
    return values as CSSProperties;
}

/** Un número que sube desde cero hasta su valor. */
export function CountUp({
    value,
    delay = 0,
    duration = 1.1,
    suffix = '',
}: {
    value: number;
    delay?: number;
    duration?: number;
    suffix?: string;
}) {
    const ref = useRef<HTMLSpanElement>(null);
    const reducedMotion = useReducedMotion();
    const target = Math.round(value);

    useEffect(() => {
        const node = ref.current;

        if (!node) {
            return;
        }

        if (reducedMotion) {
            node.textContent = `${target}${suffix}`;

            return;
        }

        const controls = animate(0, target, {
            duration,
            delay,
            ease: EASE_OUT,
            onUpdate: (latest) => {
                node.textContent = `${Math.round(latest)}${suffix}`;
            },
        });

        return () => controls.stop();
    }, [target, delay, duration, suffix, reducedMotion]);

    return (
        <span
            ref={ref}
            className="tabular-nums"
            aria-label={`${target}${suffix}`}
        >
            0{suffix}
        </span>
    );
}

/** Entrada suave la primera vez que el bloque aparece en pantalla. */
export function Reveal({
    children,
    delay = 0,
    className,
}: {
    children: ReactNode;
    delay?: number;
    className?: string;
}) {
    return (
        <motion.div
            className={className}
            initial={{ opacity: 0, y: 32 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '0px 0px -12% 0px' }}
            transition={{ duration: 0.75, delay, ease: EASE_OUT }}
        >
            {children}
        </motion.div>
    );
}
