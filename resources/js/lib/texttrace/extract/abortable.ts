/** Hace que una promesa se rechace en cuanto se cancela la operación. */
export function abortable<T>(
    promise: Promise<T>,
    signal: AbortSignal,
): Promise<T> {
    return new Promise((resolve, reject) => {
        const onAbort = () => reject(signal.reason);

        if (signal.aborted) {
            onAbort();
        } else {
            signal.addEventListener('abort', onAbort, { once: true });
        }

        promise
            .then(resolve, reject)
            .finally(() => signal.removeEventListener('abort', onAbort));
    });
}
