import type { CSSProperties } from 'react';
import type { NodeShape } from '@/types/canvas';

const paths = {
    diamond: 'M50 1 99 50 50 99 1 50Z',
    hexagon: 'M21 1 H79 L99 50 79 99 H21 L1 50Z',
    cylinder: 'M1 17 C1 8 23 1 50 1 S99 8 99 17 V83 C99 92 77 99 50 99 S1 92 1 83Z',
};

interface ShapeSilhouetteProps {
    shape: NodeShape;
    fill: string;
    outline: string;
}

export function ShapeSilhouette({ shape, fill, outline }: ShapeSilhouetteProps) {
    if (shape === 'diamond' || shape === 'hexagon' || shape === 'cylinder') {
        return (
            <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full overflow-visible">
                <path d={paths[shape]} fill={fill} stroke={outline} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                {shape === 'cylinder' && <path d="M1 17 C1 26 23 33 50 33 S99 26 99 17" fill="none" stroke={outline} vectorEffect="non-scaling-stroke" />}
            </svg>
        );
    }

    const style: CSSProperties = {
        backgroundColor: fill,
        borderColor: outline,
        borderRadius: shape === 'circle' ? '50%' : shape === 'pill' ? 9999 : 12,
    };
    return <div aria-hidden="true" className="pointer-events-none absolute inset-0 border" style={style} />;
}
