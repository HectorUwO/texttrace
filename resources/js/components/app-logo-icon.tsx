import type { SVGAttributes } from 'react';

export default function AppLogoIcon(props: SVGAttributes<SVGElement>) {
    return (
        <svg {...props} viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
            <rect x="3" y="5" width="26" height="4" rx="2" opacity="0.45" />
            <rect x="3" y="14" width="19" height="4" rx="2" />
            <rect x="3" y="23" width="13" height="4" rx="2" opacity="0.45" />
            <circle cx="25" cy="25" r="4" />
        </svg>
    );
}
