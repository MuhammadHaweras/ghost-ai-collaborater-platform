import { usePage } from '@inertiajs/react';
import { useId } from 'react';
import { Button } from '@/components/ui/button';

const providers = [
    {
        id: 'google',
        label: 'Google',
        icon: <GoogleMark />,
    },
    {
        id: 'github',
        label: 'GitHub',
        icon: (
            <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className="size-5">
                <path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656" />
            </svg>
        ),
    },
];

export function SocialButtons({ connected }: { connected?: string[] }) {
    const { errors } = usePage().props;

    return (
        <div className="grid gap-2">
            {providers.map(({ id, label, icon }) => (
                connected?.includes(id) ? (
                    <p key={id} className="text-sm text-copy-secondary">{label} connected</p>
                ) : (
                    <Button key={id} variant="outline" asChild>
                        <a href={`/auth/${id}/redirect`}>
                            {icon}
                            {connected ? 'Connect' : 'Continue with'} {label}
                        </a>
                    </Button>
                )
            ))}
            {errors.social && <p role="alert" className="text-sm text-error">{errors.social}</p>}
        </div>
    );
}

function GoogleMark() {
    const id = useId();
    const outlineId = `${id}-outline`;
    const blurId = `${id}-blur`;
    const gradient = [
        '#ff4641 4.15deg',
        '#3186ff 39.15deg 72deg',
        '#00a5b7 96.75deg',
        '#0ebc5f 120.9deg 154.72deg',
        '#6cc400 179.14deg',
        '#ffcc00 203.59deg',
        '#ffd314 226.92deg',
        '#ffcc00 251.69deg',
        '#ff6a2b 273.13deg',
        '#ff4641 289.31deg',
    ].join(', ');

    return (
        <svg aria-hidden="true" viewBox="10 10 20 20" className="size-5">
            <defs>
                <clipPath id={outlineId}>
                    <path d="M29.3987 18.1814H19.9849V22.0445H25.3598C25.1286 23.294 24.4294 24.3596 23.3676 25.0712C22.4746 25.6716 21.3266 26.0211 19.9849 26.0211C17.3864 26.0211 15.1823 24.2666 14.3947 21.9004C14.1952 21.2989 14.0853 20.6599 14.0853 19.9983C14.0853 19.3367 14.1952 18.6966 14.3947 18.0962C15.1823 15.7311 17.3864 13.9755 19.9849 13.9755C21.4524 13.9755 22.767 14.4816 23.8039 15.4713L26.6653 12.6057C24.936 10.9908 22.6786 10 19.9849 10C16.0832 10 12.705 12.2414 11.0618 15.5076C10.383 16.8592 10 18.3834 10 19.9994C10 21.6155 10.383 23.1396 11.0618 24.4913C12.705 27.7597 16.0832 30 19.9849 30C22.6797 30 24.9485 29.1137 26.6018 27.5861C28.4887 25.8452 29.5732 23.2702 29.5732 20.2275C29.5732 19.5182 29.5131 18.835 29.3987 18.1825V18.1814Z" />
                </clipPath>
                <filter id={blurId} x="0" y="0" width="40" height="40" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                    <feGaussianBlur stdDeviation="1" />
                </filter>
            </defs>
            <g clipPath={`url(#${outlineId})`}>
                <foreignObject x="0" y="0" width="40" height="40" filter={`url(#${blurId})`}>
                    <div className="size-full" style={{ background: `conic-gradient(from 45deg at 49.2% 49.5%, ${gradient})` }} />
                </foreignObject>
                <ellipse cx="20.05" cy="20.24" rx="5.4" ry="2.84" transform="rotate(24.45 20.05 20.24)" fill="#3186ff" filter={`url(#${blurId})`} />
                <ellipse cx="25.27" cy="16.22" rx="7.41" ry="2.38" fill="#ff4641" filter={`url(#${blurId})`} />
                <ellipse cx="29.54" cy="12.93" rx="7.41" ry="2.38" fill="#ff5b8b" filter={`url(#${blurId})`} />
                <ellipse cx="24.48" cy="19.88" rx="8.51" ry="3.11" fill="#3186ff" filter={`url(#${blurId})`} />
                <ellipse cx="25.18" cy="14.02" rx="4.54" ry="2.38" transform="rotate(-28.66 25.18 14.02)" fill="#ff4641" filter={`url(#${blurId})`} />
            </g>
        </svg>
    );
}
