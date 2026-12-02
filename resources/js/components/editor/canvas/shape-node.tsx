import { Handle, NodeResizer, NodeToolbar, Position, type NodeProps } from '@xyflow/react';
import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { NODE_COLORS, NODE_HANDLES, isNodeColor, type NodeHandle } from '@/types/canvas';
import { type FlowNode, useCanvasInteractions } from './canvas-interactions';
import { ShapeSilhouette } from './shape-silhouette';

const positions: Record<NodeHandle, Position> = {
    top: Position.Top,
    right: Position.Right,
    bottom: Position.Bottom,
    left: Position.Left,
};
const colors = Object.keys(NODE_COLORS).filter(isNodeColor);

export const ShapeNode = memo(function ShapeNode({ id, data, selected }: NodeProps<FlowNode>) {
    const { canEdit, changeNodeLabel, finishNodeLabelEdit, changeNodeColor, resizeNode } = useCanvasInteractions();
    const [isEditing, setIsEditing] = useState(false);
    const input = useRef<HTMLTextAreaElement>(null);
    const palette = NODE_COLORS[data.color];
    const circle = data.shape === 'circle';
    const editing = isEditing && canEdit;
    const labelBounds = data.shape === 'diamond' ? 'h-[48%] w-[55%]' : data.shape === 'circle' || data.shape === 'hexagon' ? 'h-[64%] w-[72%]' : 'h-[72%] w-[86%]';

    useLayoutEffect(() => {
        if (editing) {
            const field = input.current;
            field?.focus();
            field?.setSelectionRange(field.value.length, field.value.length);
        }
    }, [editing]);

    function closeLabelEditor() {
        finishNodeLabelEdit();
        setIsEditing(false);
    }

    return (
        <div className="canvas-shape group flex size-full items-center justify-center" style={{ color: palette.text }}>
            <ShapeSilhouette shape={data.shape} fill={palette.fill} outline={selected ? palette.text : 'var(--border-subtle)'} />
            <NodeResizer
                isVisible={selected && canEdit}
                keepAspectRatio={circle}
                minWidth={circle ? 64 : 80}
                minHeight={circle ? 64 : data.shape === 'diamond' ? 64 : 48}
                color="var(--text-secondary)"
                handleClassName="canvas-resize-handle"
                lineClassName="canvas-resize-line"
                onResizeEnd={(_, size) => resizeNode(id, size)}
            />
            <div className={`relative flex ${labelBounds} ${data.shape === 'cylinder' ? 'translate-y-[12%]' : ''} flex-col items-center justify-center text-center`}>
                {editing ? (
                    <textarea
                        ref={input}
                        aria-label="Node label"
                        placeholder="Add label"
                        rows={1}
                        value={data.label}
                        className="nodrag nopan nowheel canvas-node-label block w-full resize-none rounded-md border border-current bg-transparent px-1 py-0.5 text-center text-sm leading-tight outline-none placeholder:opacity-65"
                        onChange={(event) => changeNodeLabel(id, event.target.value)}
                        onBlur={closeLabelEditor}
                        onPointerDown={(event) => event.stopPropagation()}
                        onDoubleClick={(event) => event.stopPropagation()}
                        onKeyDown={(event) => {
                            event.stopPropagation();
                            if (event.key === 'Escape') {
                                event.preventDefault();
                                closeLabelEditor();
                            }
                        }}
                    />
                ) : (
                    <div
                        className={`max-h-full w-full overflow-hidden wrap-anywhere px-1 py-1 text-sm leading-tight whitespace-pre-wrap ${data.label ? '' : 'opacity-55'}`}
                        onDoubleClick={(event) => {
                            if (!canEdit) return;
                            event.stopPropagation();
                            setIsEditing(true);
                        }}
                    >{data.label || 'Add label'}</div>
                )}
            </div>
            {NODE_HANDLES.map((side) => (
                <Handle key={side} id={side} type="source" position={positions[side]} isConnectable={canEdit} className="canvas-connection-handle" />
            ))}
            {selected && canEdit && (
                <NodeToolbar isVisible offset={12} className="nodrag nopan nowheel" onPointerDown={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
                    <div role="group" aria-label="Node colors" className="flex gap-1 rounded-full border border-surface-border bg-elevated p-1.5 shadow-lg">
                        {colors.map((color) => {
                            const swatch = NODE_COLORS[color];
                            return (
                                <button
                                    key={color}
                                    type="button"
                                    title={swatch.label}
                                    aria-label={swatch.label}
                                    aria-pressed={data.color === color}
                                    className="canvas-color-swatch size-6 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                    style={{ '--swatch-fill': swatch.fill, '--swatch-ink': swatch.text } as CSSProperties}
                                    onClick={() => changeNodeColor(id, color)}
                                    onKeyDown={(event) => event.stopPropagation()}
                                />
                            );
                        })}
                    </div>
                </NodeToolbar>
            )}
        </div>
    );
});
