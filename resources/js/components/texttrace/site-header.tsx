import { Link, usePage } from '@inertiajs/react';
import { LayoutGrid, LogIn, Moon, Sun } from 'lucide-react';
import {
    motion,
    useMotionValueEvent,
    useScroll,
    useSpring,
} from 'motion/react';
import { useState } from 'react';
import AppLogoIcon from '@/components/app-logo-icon';
import { Button } from '@/components/ui/button';
import { useAppearance } from '@/hooks/use-appearance';
import { dashboard, login } from '@/routes';

/** Las secciones viven en la portada; se enlazan también desde otras páginas. */
export const SECTIONS = [
    { id: 'como-funciona', label: 'Cómo funciona' },
    { id: 'dos-detectores', label: 'Dos detectores' },
    { id: 'formatos', label: 'Formatos' },
    { id: 'preguntas', label: 'Preguntas' },
];

const NAV_LINK =
    'relative py-1 transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-trace-human after:transition-transform after:duration-300 hover:text-ink hover:after:scale-x-100 dark:hover:text-white';

export default function SiteHeader() {
    const { auth, name } = usePage().props;
    const { resolvedAppearance, updateAppearance } = useAppearance();
    const isDark = resolvedAppearance === 'dark';
    const { scrollY, scrollYProgress } = useScroll();
    const progress = useSpring(scrollYProgress, {
        stiffness: 140,
        damping: 28,
    });
    const [isScrolled, setIsScrolled] = useState(false);

    useMotionValueEvent(scrollY, 'change', (latest) => {
        setIsScrolled(latest > 24);
    });

    return (
        <header
            className={`sticky top-0 z-40 border-b backdrop-blur-md transition-colors duration-300 ${
                isScrolled
                    ? 'border-ink/10 bg-paper/85 dark:border-white/10 dark:bg-night/85'
                    : 'border-transparent bg-transparent'
            }`}
        >
            <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
                <Link href="/" className="group flex items-center gap-2">
                    <AppLogoIcon className="size-7 fill-trace-human transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6" />
                    <span className="font-display text-xl font-extrabold tracking-tight">
                        {name}
                    </span>
                </Link>

                <nav
                    aria-label="Secciones"
                    className="hidden gap-6 text-sm font-medium text-ink/65 lg:flex dark:text-white/65"
                >
                    <Link href="/analizar" className={NAV_LINK}>
                        Analizar
                    </Link>
                    {SECTIONS.map((section) => (
                        <a
                            key={section.id}
                            href={`/#${section.id}`}
                            className={NAV_LINK}
                        >
                            {section.label}
                        </a>
                    ))}
                </nav>

                <div className="flex items-center gap-1">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                            updateAppearance(isDark ? 'light' : 'dark')
                        }
                        aria-label="Cambiar entre modo claro y oscuro"
                    >
                        {/* El servidor no conoce el tema: lo decide el CSS. */}
                        <Sun className="hidden dark:block" />
                        <Moon className="dark:hidden" />
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                        {auth.user ? (
                            <Link href={dashboard()}>
                                <LayoutGrid />
                                Panel
                            </Link>
                        ) : (
                            <Link href={login()}>
                                <LogIn />
                                Iniciar sesión
                            </Link>
                        )}
                    </Button>
                </div>
            </div>

            <motion.div
                aria-hidden
                style={{ scaleX: progress }}
                className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-trace-human"
            />
        </header>
    );
}
