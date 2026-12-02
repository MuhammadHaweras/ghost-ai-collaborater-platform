import { NODE_COLORS } from '@/types/canvas';
import { ShapeSilhouette } from './canvas/shape-silhouette';
import type { CanvasTemplate } from './starter-templates';

const viewport = { width: 280, height: 144, padding: 12 };

export function StarterTemplatePreview({ graph }: { graph: CanvasTemplate['graph'] }) {
    const { width, height, padding } = viewport;
    const left = Math.min(...graph.nodes.map(({ position }) => position.x));
    const top = Math.min(...graph.nodes.map(({ position }) => position.y));
    const right = Math.max(...graph.nodes.map(({ position, width }) => position.x + width));
    const bottom = Math.max(...graph.nodes.map(({ position, height }) => position.y + height));
    const scale = Math.min((width - 2 * padding) / (right - left), (height - 2 * padding) / (bottom - top));
    const offsetX = (width - (right - left) * scale) / 2;
    const offsetY = (height - (bottom - top) * scale) / 2;
    const nodes = new Map(graph.nodes.map((node) => [node.id, {
        ...node,
        x: (node.position.x - left) * scale + offsetX,
        y: (node.position.y - top) * scale + offsetY,
        width: node.width * scale,
        height: node.height * scale,
    }]));

    return (
        <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} className="block aspect-[280/144] w-full rounded-xl border border-surface-border bg-base">
            {graph.edges.map((edge) => {
                const source = nodes.get(edge.source);
                const target = nodes.get(edge.target);
                if (!source || !target) return null;

                return <line key={edge.id} x1={source.x + source.width / 2} y1={source.y + source.height / 2} x2={target.x + target.width / 2} y2={target.y + target.height / 2} stroke="var(--border-subtle)" strokeWidth="1.5" />;
            })}
            {Array.from(nodes.values(), ({ id, x, y, width, height, data }) => {
                const palette = NODE_COLORS[data.color];
                const labelWidth = data.shape === 'diamond' ? 'w-[58%]' : 'w-[82%]';

                return (
                    <foreignObject key={id} x={x} y={y} width={width} height={height} className="overflow-visible">
                        <div className="relative flex size-full items-center justify-center" style={{ color: palette.text }}>
                            <ShapeSilhouette shape={data.shape} fill={palette.fill} outline={palette.text} />
                            <span className={`relative ${labelWidth} ${data.shape === 'cylinder' ? 'translate-y-[20%]' : ''} text-center text-[8px] leading-[1.05] font-medium`}>{data.label}</span>
                        </div>
                    </foreignObject>
                );
            })}
        </svg>
    );
}
