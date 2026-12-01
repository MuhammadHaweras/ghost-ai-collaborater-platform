import type { DragEvent, RefObject } from 'react';
import { DEFAULT_NODE_COLOR, NODE_COLORS, NODE_SHAPES, isNodeShape, type NodeShape } from '@/types/canvas';
import { ShapeSilhouette } from './shape-silhouette';

const shapeMimeType = 'application/x-ghost-ai-shape';
const shapes = Object.keys(NODE_SHAPES).filter(isNodeShape);

export function isShapeDrag(transfer: DataTransfer) {
    return transfer.types.includes(shapeMimeType);
}

export function shapeFromDrop(transfer: DataTransfer) {
    try {
        const payload: unknown = JSON.parse(transfer.getData(shapeMimeType));
        if (typeof payload !== 'object' || payload === null || !('shape' in payload) || !isNodeShape(payload.shape)) return null;
        const dimensions = NODE_SHAPES[payload.shape];
        return 'width' in payload && payload.width === dimensions.width && 'height' in payload && payload.height === dimensions.height
            ? payload.shape : null;
    } catch {
        return null;
    }
}

interface ShapePanelProps {
    enabled: boolean;
    dragImage: RefObject<HTMLCanvasElement | null>;
    onDragShape: (shape: NodeShape, clientX: number, clientY: number) => void;
    onDragShapeEnd: () => void;
}

export function ShapePanel({ enabled, dragImage, onDragShape, onDragShapeEnd }: ShapePanelProps) {
    const neutral = NODE_COLORS[DEFAULT_NODE_COLOR];

    function startDrag(event: DragEvent<HTMLButtonElement>, shape: NodeShape) {
        const { width, height } = NODE_SHAPES[shape];
        event.dataTransfer.setData(shapeMimeType, JSON.stringify({ shape, width, height }));
        event.dataTransfer.effectAllowed = 'copy';
        if (dragImage.current) event.dataTransfer.setDragImage(dragImage.current, 0, 0);
        onDragShape(shape, event.clientX, event.clientY);
    }

    return (
        <div role="group" aria-label="Drag shapes onto the canvas" className="nodrag nopan absolute bottom-3 left-1/2 z-[6] flex -translate-x-1/2 items-center gap-1 rounded-full border border-surface-border bg-surface p-1.5 shadow-lg sm:bottom-4">
            {shapes.map((shape) => (
                <button
                    key={shape}
                    type="button"
                    title={`Drag ${NODE_SHAPES[shape].label.toLowerCase()} to canvas`}
                    aria-label={NODE_SHAPES[shape].label}
                    disabled={!enabled}
                    draggable={enabled}
                    className="grid size-9 place-items-center rounded-full hover:bg-subtle focus-visible:outline-2 focus-visible:outline-brand enabled:cursor-grab disabled:opacity-40"
                    onDragStart={(event) => startDrag(event, shape)}
                    onDrag={(event) => {
                        if (event.clientX || event.clientY) onDragShape(shape, event.clientX, event.clientY);
                    }}
                    onDragEnd={onDragShapeEnd}
                >
                    <span className={`pointer-events-none relative block ${shape === 'circle' ? 'size-4' : 'h-4 w-6'}`}>
                        <ShapeSilhouette shape={shape} fill={neutral.fill} outline="var(--text-secondary)" />
                    </span>
                </button>
            ))}
        </div>
    );
}
