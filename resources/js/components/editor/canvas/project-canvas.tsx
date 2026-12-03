import {
    Background, BackgroundVariant, ConnectionLineType, ConnectionMode, ControlButton, Controls, MarkerType, MiniMap,
    ReactFlow, ReactFlowProvider, ViewportPortal, useReactFlow, type Connection, type EdgeChange, type NodeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import '../../../../css/canvas.css';
import { LoaderCircle, MousePointer2, Redo2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent } from 'react';
import { Button } from '@/components/ui/button';
import { DEFAULT_NODE_COLOR, NODE_COLORS, NODE_SHAPES, isNodeHandle, type CanvasPosition, type NodeShape } from '@/types/canvas';
import { materializeTemplateGraph, type CanvasTemplate } from '../starter-templates';
import type { ProjectAiSignal } from '../use-project-ai';
import type { SpecCanvasAvailability } from '../use-project-specs';
import { CanvasInteractionsContext, type FlowEdge, type FlowNode } from './canvas-interactions';
import { ConnectionEdge } from './connection-edge';
import { ShapeNode } from './shape-node';
import { ShapePanel, isShapeDrag, shapeFromDrop } from './shape-panel';
import { ShapeSilhouette } from './shape-silhouette';
import { useProjectRoom, type CanvasSaveStatus, type RoomStatus } from './use-project-room';

const nodeTypes = { shape: ShapeNode };
const edgeTypes = { connection: ConnectionEdge };
const arrow = { type: MarkerType.ArrowClosed, color: 'var(--canvas-edge-color)', width: 16, height: 16 };
const statusText: Record<RoomStatus, string> = {
    connecting: 'Connecting',
    synced: 'Live',
    disconnected: 'Disconnected',
    'access-denied': 'Room access denied',
    'load-failed': 'Canvas could not load',
};
const saveStatusText: Record<CanvasSaveStatus, string> = {
    saving: 'Saving…',
    saved: 'Saved',
    failed: 'Save failed',
};

interface LocalNode {
    selected?: boolean;
    position?: CanvasPosition;
    dimensions?: { width: number; height: number };
}

interface DragPreview {
    shape: NodeShape;
    x: number;
    y: number;
    zoom: number;
}

interface ProjectCanvasProps {
    tokenUrl: string;
    memberId: string;
    memberName: string;
    starterTemplate: CanvasTemplate | null;
    onStarterHandled: () => void;
    onAiSignal: (signal: ProjectAiSignal) => void;
    aiActivity: string | null;
    onSpecAvailabilityChange: (availability: SpecCanvasAvailability) => void;
}

export default function ProjectCanvas(props: ProjectCanvasProps) {
    return <ReactFlowProvider><ProjectFlow {...props} /></ReactFlowProvider>;
}

function ProjectFlow({ tokenUrl, memberId, memberName, starterTemplate, onStarterHandled, onAiSignal, aiActivity, onSpecAvailabilityChange }: ProjectCanvasProps) {
    const { document, graph, history, status, saveStatus, cursors, publishCursor, retry, getSyncedDocument } = useProjectRoom(tokenUrl, memberId, memberName, onAiSignal);
    const { screenToFlowPosition, fitView, getZoom, viewportInitialized } = useReactFlow<FlowNode, FlowEdge>();
    const [localNodes, setLocalNodes] = useState(() => new Map<string, LocalNode>());
    const [selectedEdges, setSelectedEdges] = useState(() => new Set<string>());
    const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);
    const canvasRef = useRef<HTMLElement>(null);
    const dragImage = useRef<HTMLCanvasElement>(null);
    const dragShape = useRef<NodeShape | null>(null);
    const cursorFrame = useRef<number | null>(null);
    const cursorPosition = useRef<CanvasPosition | null>(null);
    const hasFit = useRef(false);
    const canEdit = status === 'synced' && document !== null;
    const hasNodes = graph.nodes.length > 0;

    useLayoutEffect(() => {
        if (status === 'connecting') onSpecAvailabilityChange('connecting');
        else if (status !== 'synced') onSpecAvailabilityChange('unavailable');
        else if (saveStatus !== 'saved') onSpecAvailabilityChange(saveStatus);
        else onSpecAvailabilityChange(hasNodes ? 'ready' : 'empty');
    }, [status, saveStatus, hasNodes, onSpecAvailabilityChange]);

    const nodes = useMemo<FlowNode[]>(() => graph.nodes.map((node) => {
        const local = localNodes.get(node.id);
        const dimensions = canEdit && local?.dimensions ? local.dimensions : { width: node.width, height: node.height };
        return {
            id: node.id,
            type: 'shape',
            position: (canEdit && local?.position) || node.position,
            ...dimensions,
            measured: dimensions,
            data: node.data,
            selected: local?.selected ?? false,
            ariaLabel: node.data.label || NODE_SHAPES[node.data.shape].label,
        };
    }), [graph.nodes, localNodes, canEdit]);

    const edges = useMemo<FlowEdge[]>(() => graph.edges.map((edge) => ({
        ...edge, type: 'connection', markerEnd: arrow, selected: selectedEdges.has(edge.id),
    })), [graph.edges, selectedEdges]);

    const interactions = useMemo(() => ({
        canEdit,
        changeNodeLabel: (id: string, label: string) => { if (canEdit) document.setNodeLabel(id, label); },
        finishNodeLabelEdit: () => document?.finishNodeLabelEdit(),
        changeNodeColor: (id: string, color: keyof typeof NODE_COLORS) => { if (canEdit) document.setNodeColor(id, color); },
        resizeNode: (id: string, { x, y, width, height }: { x: number; y: number; width: number; height: number }) => {
            if (canEdit) document.resizeNode(id, { x, y }, width, height);
        },
        changeEdgeLabel: (id: string, label: string) => { if (canEdit) document.setEdgeLabel(id, label); },
    }), [canEdit, document]);

    const changeHistory = useCallback((action: 'undo' | 'redo') => {
        if (!canEdit || getSyncedDocument() !== document) return false;

        document[action]();
        return true;
    }, [canEdit, document, getSyncedDocument]);

    useEffect(() => {
        function handleHistoryShortcut(event: KeyboardEvent) {
            if (event.defaultPrevented || event.isComposing || event.altKey || (!event.ctrlKey && !event.metaKey)) return;

            const key = event.key.toLowerCase();
            if (key !== 'z' && (key !== 'y' || event.shiftKey)) return;

            const target = event.target;
            if (!(target instanceof Element) || (target !== window.document.body && !canvasRef.current?.contains(target))) return;
            if (target.closest('input, textarea, select, [contenteditable], [role="textbox"]')) return;

            if (changeHistory(key === 'z' && !event.shiftKey ? 'undo' : 'redo')) event.preventDefault();
        }

        window.addEventListener('keydown', handleHistoryShortcut);
        return () => window.removeEventListener('keydown', handleHistoryShortcut);
    }, [changeHistory]);

    useEffect(() => {
        if (!starterTemplate || !canEdit || getSyncedDocument() !== document) return;

        document.initializeGraph(materializeTemplateGraph(starterTemplate));
        onStarterHandled();
    }, [starterTemplate, canEdit, document, getSyncedDocument, onStarterHandled]);

    useEffect(() => {
        if (!viewportInitialized || status !== 'synced' || starterTemplate || hasFit.current) return;

        const frame = requestAnimationFrame(() => {
            hasFit.current = true;
            if (nodes.length > 0) void fitView({ padding: 0.2 });
        });
        return () => cancelAnimationFrame(frame);
    }, [status, starterTemplate, nodes.length, fitView, viewportInitialized]);

    useEffect(() => () => {
        if (cursorFrame.current !== null) cancelAnimationFrame(cursorFrame.current);
    }, []);

    useEffect(() => {
        if (canEdit) return;
        dragShape.current = null;
        setDragPreview(null);
        setLocalNodes((previous) => new Map([...previous].filter(([, local]) => local.selected).map(([id]) => [id, { selected: true }])));
    }, [canEdit]);

    function changeNodes(changes: NodeChange<FlowNode>[]) {
        const relevant = changes.filter((change) => change.type === 'select' || (canEdit && (
            change.type === 'position' || (change.type === 'dimensions' && typeof change.resizing === 'boolean')
        )));
        if (relevant.length === 0) return;

        const positions = new Map<string, CanvasPosition>();
        for (const change of relevant) {
            if (change.type === 'position' && change.dragging === false && change.position) positions.set(change.id, change.position);
        }
        if (canEdit && positions.size > 0) document.moveNodes(positions);

        setLocalNodes((previous) => {
            const updated = new Map(previous);
            for (const change of relevant) {
                if (change.type !== 'select' && change.type !== 'position' && change.type !== 'dimensions') continue;
                const local = { ...updated.get(change.id) };
                if (change.type === 'select') local.selected = change.selected;
                if (change.type === 'position') local.position = change.dragging === false ? undefined : change.position;
                if (change.type === 'dimensions') {
                    local.dimensions = change.resizing ? change.dimensions : undefined;
                    if (!change.resizing) local.position = undefined;
                }
                if (local.selected || local.position || local.dimensions) updated.set(change.id, local);
                else updated.delete(change.id);
            }
            return updated;
        });
    }

    function changeEdges(changes: EdgeChange<FlowEdge>[]) {
        const selection = changes.filter((change) => change.type === 'select');
        if (selection.length === 0) return;
        setSelectedEdges((previous) => {
            const updated = new Set(previous);
            for (const { id, selected } of selection) {
                if (selected) updated.add(id);
                else updated.delete(id);
            }
            return updated;
        });
    }

    function connect({ source, target, sourceHandle, targetHandle }: Connection) {
        if (!canEdit) return;
        document.addEdge({
            id: crypto.randomUUID(), source, target,
            sourceHandle: isNodeHandle(sourceHandle) ? sourceHandle : undefined,
            targetHandle: isNodeHandle(targetHandle) ? targetHandle : undefined,
            data: {},
        });
    }

    function clearCursor() {
        if (cursorFrame.current !== null) cancelAnimationFrame(cursorFrame.current);
        cursorFrame.current = null;
        if (cursorPosition.current) publishCursor(null);
        cursorPosition.current = null;
    }

    function moveCursor(event: PointerEvent) {
        if (!canEdit) return;
        cursorPosition.current = screenToFlowPosition({ x: event.clientX, y: event.clientY });
        if (cursorFrame.current === null) {
            cursorFrame.current = requestAnimationFrame(() => {
                cursorFrame.current = null;
                if (cursorPosition.current) publishCursor(cursorPosition.current);
            });
        }
    }

    function previewShape(shape: NodeShape, x: number, y: number) {
        dragShape.current = shape;
        setDragPreview({ shape, x, y, zoom: getZoom() });
        clearCursor();
    }

    function clearDrag() {
        dragShape.current = null;
        setDragPreview(null);
    }

    function allowDrop(event: DragEvent) {
        if (!canEdit || !isShapeDrag(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        if (dragShape.current) previewShape(dragShape.current, event.clientX, event.clientY);
    }

    function dropShape(event: DragEvent) {
        clearDrag();
        if (!canEdit || !isShapeDrag(event.dataTransfer)) return;
        event.preventDefault();
        const shape = shapeFromDrop(event.dataTransfer);
        if (!shape) return;

        const { width, height } = NODE_SHAPES[shape];
        const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
        document.addNode({
            id: crypto.randomUUID(), width, height,
            position: { x: position.x - width / 2, y: position.y - height / 2 },
            data: { label: '', shape, color: DEFAULT_NODE_COLOR },
        });
    }

    const neutral = NODE_COLORS[DEFAULT_NODE_COLOR];

    return (
        <main
            ref={canvasRef}
            aria-label="Editor canvas"
            className="project-canvas relative h-full w-full bg-base"
            onDragOver={allowDrop}
            onDrop={dropShape}
            onPointerMove={moveCursor}
            onPointerLeave={clearCursor}
            onPointerCancel={clearCursor}
        >
            <CanvasInteractionsContext.Provider value={interactions}>
                <ReactFlow<FlowNode, FlowEdge>
                    nodes={nodes}
                    edges={edges}
                    nodeTypes={nodeTypes}
                    edgeTypes={edgeTypes}
                    onNodesChange={changeNodes}
                    onEdgesChange={changeEdges}
                    onConnect={connect}
                    onDelete={({ nodes: deletedNodes, edges: deletedEdges }) => {
                        if (canEdit) document.remove(new Set(deletedNodes.map(({ id }) => id)), new Set(deletedEdges.map(({ id }) => id)));
                    }}
                    nodesDraggable={canEdit}
                    nodesConnectable={canEdit}
                    edgesReconnectable={false}
                    deleteKeyCode={canEdit ? ['Backspace', 'Delete'] : null}
                    connectionMode={ConnectionMode.Loose}
                    connectionLineType={ConnectionLineType.SmoothStep}
                    colorMode="dark"
                    minZoom={0.15}
                    maxZoom={3}
                    proOptions={{ hideAttribution: true }}
                    zoomOnDoubleClick={false}
                >
                    <Background variant={BackgroundVariant.Dots} color="var(--border-subtle)" gap={20} size={1} />
                    <Controls showInteractive={false}>
                        <ControlButton
                            aria-label="Undo"
                            aria-keyshortcuts="Control+Z Meta+Z"
                            title="Undo (Ctrl+Z)"
                            className="canvas-history-button focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
                            disabled={!canEdit || !history.canUndo}
                            onClick={() => changeHistory('undo')}
                        >
                            <Undo2 aria-hidden="true" />
                        </ControlButton>
                        <ControlButton
                            aria-label="Redo"
                            aria-keyshortcuts="Control+Y Control+Shift+Z Meta+Y Meta+Shift+Z"
                            title="Redo (Ctrl+Y)"
                            className="canvas-history-button focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
                            disabled={!canEdit || !history.canRedo}
                            onClick={() => changeHistory('redo')}
                        >
                            <Redo2 aria-hidden="true" />
                        </ControlButton>
                    </Controls>
                    <MiniMap<FlowNode> pannable zoomable nodeColor={(node) => NODE_COLORS[node.data.color].fill} nodeStrokeColor={(node) => NODE_COLORS[node.data.color].text} />
                    <ViewportPortal>
                        {cursors.map(({ clientId, name, hue, position }) => (
                            <div key={clientId} className="pointer-events-none absolute top-0 left-0 z-[5] flex items-start gap-0.5" style={{ transform: `translate(${position.x}px, ${position.y}px)`, color: `hsl(${hue} 72% 68%)` }} aria-hidden="true">
                                <MousePointer2 className="size-5 shrink-0" aria-hidden="true" />
                                <span className="max-w-36 truncate rounded-full border border-current bg-elevated px-2 py-0.5 text-xs shadow-sm">{name}</span>
                            </div>
                        ))}
                    </ViewportPortal>
                </ReactFlow>
            </CanvasInteractionsContext.Provider>
            <div className="absolute top-3 right-3 z-[6] flex max-w-[calc(100%-1.5rem)] flex-col items-end gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-surface-border bg-surface px-3 py-1.5 text-xs shadow-sm">
                    <span role="status" className="flex items-center gap-1.5 text-copy-secondary">
                        <span aria-hidden="true" className={`size-1.5 rounded-full ${status === 'synced' ? 'bg-success' : status === 'access-denied' ? 'bg-error' : 'bg-warning'}`} />
                        {statusText[status]}
                        {starterTemplate && status !== 'access-denied' && <span>· {starterTemplate.name} pending</span>}
                    </span>
                    {status !== 'access-denied' && status !== 'load-failed' && (
                        <span role="status" className={saveStatus === 'failed' ? 'text-error' : 'text-copy-muted'}>
                            {saveStatusText[saveStatus]}
                        </span>
                    )}
                    {(status === 'disconnected' || status === 'access-denied' || status === 'load-failed')
                        && <Button type="button" variant="ghost" size="xs" className="h-5 px-1.5" onClick={retry}>Retry</Button>}
                </div>
                {aiActivity && (
                    <div role="status" className="flex items-center gap-1.5 rounded-xl border border-surface-border bg-surface px-2.5 py-1.5 text-xs text-ai-text shadow-sm">
                        <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
                        {aiActivity}
                    </div>
                )}
            </div>
            <ShapePanel enabled={canEdit} dragImage={dragImage} onDragShape={previewShape} onDragShapeEnd={clearDrag} />
            <canvas ref={dragImage} width={1} height={1} aria-hidden="true" className="pointer-events-none fixed top-0 left-0" />
            {canEdit && dragPreview && (
                <div aria-hidden="true" className="pointer-events-none fixed z-[7] -translate-x-1/2 -translate-y-1/2 opacity-75" style={{
                    left: dragPreview.x,
                    top: dragPreview.y,
                    width: NODE_SHAPES[dragPreview.shape].width * dragPreview.zoom,
                    height: NODE_SHAPES[dragPreview.shape].height * dragPreview.zoom,
                }}>
                    <ShapeSilhouette shape={dragPreview.shape} fill={neutral.fill} outline={neutral.text} />
                </div>
            )}
        </main>
    );
}
