import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from '@xyflow/react';
import { memo, useLayoutEffect, useRef, useState } from 'react';
import { type FlowEdge, useCanvasInteractions } from './canvas-interactions';

export const ConnectionEdge = memo(function ConnectionEdge({ id, sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, markerEnd, data, selected }: EdgeProps<FlowEdge>) {
    const { canEdit, changeEdgeLabel } = useCanvasInteractions();
    const [hovered, setHovered] = useState(false);
    const [draft, setDraft] = useState<string | null>(null);
    const input = useRef<HTMLInputElement>(null);
    const editing = useRef(false);
    const [path, labelX, labelY] = getSmoothStepPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, borderRadius: 10 });
    const active = hovered || selected || draft !== null;
    const label = data?.label;

    useLayoutEffect(() => {
        if (editing.current && canEdit) {
            input.current?.focus();
            input.current?.select();
        }
    }, [draft !== null, canEdit]);

    function beginEdit() {
        if (!canEdit || editing.current) return;
        editing.current = true;
        setDraft(label ?? '');
    }

    function commit(value: string) {
        if (!editing.current) return;
        editing.current = false;
        if (canEdit) changeEdgeLabel(id, value);
        setDraft(null);
    }

    return (
        <>
            <g
                onMouseEnter={() => setHovered(true)}
                onMouseLeave={() => setHovered(false)}
                onDoubleClick={(event) => {
                    event.stopPropagation();
                    beginEdit();
                }}
            >
                <BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={20} style={{ opacity: active ? 1 : 0.55 }} />
            </g>
            {(label || active) && (
                <EdgeLabelRenderer>
                    <div
                        className={`nodrag nopan nowheel absolute ${label || draft !== null ? 'pointer-events-auto' : 'pointer-events-none'}`}
                        style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
                        onMouseEnter={() => setHovered(true)}
                        onMouseLeave={() => setHovered(false)}
                        onPointerDown={(event) => event.stopPropagation()}
                        onDoubleClick={(event) => {
                            event.stopPropagation();
                            beginEdit();
                        }}
                    >
                        {draft !== null && canEdit ? (
                            <input
                                ref={input}
                                aria-label="Edge label"
                                placeholder="Add label"
                                value={draft}
                                className="canvas-edge-label-input rounded-full border border-brand bg-elevated px-2.5 py-1 text-center text-xs text-copy-primary outline-none"
                                onChange={(event) => setDraft(event.currentTarget.value)}
                                onBlur={(event) => commit(event.currentTarget.value)}
                                onKeyDown={(event) => {
                                    event.stopPropagation();
                                    if (event.key === 'Enter' || event.key === 'Escape') {
                                        event.preventDefault();
                                        commit(event.currentTarget.value);
                                    }
                                }}
                            />
                        ) : (
                            <span className={`block max-w-52 truncate rounded-full border border-surface-border bg-surface px-2.5 py-1 text-xs shadow-sm ${label ? 'text-copy-primary' : 'text-copy-muted'}`} title={label}>
                                {label || 'Add label'}
                            </span>
                        )}
                    </div>
                </EdgeLabelRenderer>
            )}
        </>
    );
});
