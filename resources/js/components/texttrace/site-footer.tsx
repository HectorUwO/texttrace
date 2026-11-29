import { usePage } from '@inertiajs/react';

export default function SiteFooter() {
    const { name } = usePage().props;

    return (
        <footer className="border-t border-ink/10 py-10 dark:border-white/10">
            <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 text-sm text-ink/60 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:text-white/60">
                <p>
                    © {new Date().getFullYear()} {name}. Proyecto académico.
                </p>
                <p>
                    Los resultados son estimaciones automáticas, no pruebas de
                    autoría.
                </p>
            </div>
        </footer>
    );
}
