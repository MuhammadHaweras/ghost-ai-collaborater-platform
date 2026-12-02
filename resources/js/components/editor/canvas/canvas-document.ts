import * as Y from 'yjs';
import { isCanvasPosition, isNodeColor, isNodeHandle, isNodeShape, type CanvasEdge, type CanvasGraph, type CanvasNode, type CanvasPosition, type NodeColor } from '@/types/canvas';

function isDimension(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function setPosition(node: Y.Map<unknown>, position: CanvasPosition) {
    const current = node.get('position');
    if (!isCanvasPosition(current) || current.x !== position.x || current.y !== position.y) {
        node.set('position', position);
    }
}

export interface CanvasHistory {
    canUndo: boolean;
    canRedo: boolean;
}

export class CanvasDocument {
    private readonly nodes: Y.Map<unknown>;
    private readonly edges: Y.Map<unknown>;
    private readonly document: Y.Doc;
    private readonly editOrigin = Symbol('canvas edit');
    private readonly undoManager: Y.UndoManager;
    private activeLabelEdit: string | undefined;

    constructor(document: Y.Doc) {
        this.document = document;
        this.nodes = document.getMap('nodes');
        this.edges = document.getMap('edges');
        this.undoManager = new Y.UndoManager([this.nodes, this.edges], {
            trackedOrigins: new Set([this.editOrigin]),
            captureTimeout: Infinity,
        });
    }

    subscribeHistory(listener: (history: CanvasHistory) => void) {
        const readHistory = () => ({ canUndo: this.undoManager.canUndo(), canRedo: this.undoManager.canRedo() });
        let previous = readHistory();
        const update = () => {
            const current = readHistory();
            if (previous.canUndo === current.canUndo && previous.canRedo === current.canRedo) return;

            previous = current;
            listener(current);
        };
        this.document.on('afterTransaction', update);
        listener(previous);
        return () => this.document.off('afterTransaction', update);
    }

    undo() {
        this.finishNodeLabelEdit();
        this.undoManager.undo();
    }

    redo() {
        this.finishNodeLabelEdit();
        this.undoManager.redo();
    }

    finishNodeLabelEdit() {
        this.activeLabelEdit = undefined;
        this.undoManager.stopCapturing();
    }

    private edit(change: () => void, nodeLabelId?: string) {
        if (nodeLabelId === undefined || nodeLabelId !== this.activeLabelEdit) this.undoManager.stopCapturing();

        this.activeLabelEdit = nodeLabelId;
        this.document.transact(change, this.editOrigin);
    }

    subscribe(listener: (graph: CanvasGraph) => void) {
        let lastTransaction: Y.Transaction | undefined;
        const update = (_events: readonly unknown[], transaction: Y.Transaction) => {
            if (lastTransaction === transaction) return;
            lastTransaction = transaction;
            listener(this.snapshot());
        };
        this.nodes.observeDeep(update);
        this.edges.observeDeep(update);
        return () => {
            this.nodes.unobserveDeep(update);
            this.edges.unobserveDeep(update);
        };
    }

    snapshot(): CanvasGraph {
        const nodes: CanvasNode[] = [];
        const edges: CanvasEdge[] = [];

        for (const [id, node] of this.nodes) {
            if (!(node instanceof Y.Map)) continue;
            const position = node.get('position');
            const width = node.get('width');
            const height = node.get('height');
            const label = node.get('label');
            const shape = node.get('shape');
            const color = node.get('color');

            if (isCanvasPosition(position) && isDimension(width) && isDimension(height)
                && typeof label === 'string' && isNodeShape(shape) && isNodeColor(color)) {
                nodes.push({ id, position, width, height, data: { label, shape, color } });
            }
        }

        const nodeIds = new Set(nodes.map(({ id }) => id));
        for (const [id, edge] of this.edges) {
            if (!(edge instanceof Y.Map)) continue;
            const source = edge.get('source');
            const target = edge.get('target');
            if (typeof source !== 'string' || typeof target !== 'string' || !nodeIds.has(source) || !nodeIds.has(target)) continue;

            const sourceHandle = edge.get('sourceHandle');
            const targetHandle = edge.get('targetHandle');
            const label = edge.get('label');
            edges.push({
                id, source, target,
                sourceHandle: isNodeHandle(sourceHandle) ? sourceHandle : undefined,
                targetHandle: isNodeHandle(targetHandle) ? targetHandle : undefined,
                data: { label: typeof label === 'string' ? label : undefined },
            });
        }

        return { nodes, edges };
    }

    initializeGraph({ nodes, edges }: CanvasGraph) {
        return this.document.transact(() => {
            if (this.nodes.size > 0 || this.edges.size > 0) return false;

            for (const node of nodes) this.addNode(node);
            for (const edge of edges) this.addEdge(edge);
            return true;
        });
    }

    addNode({ id, position, width, height, data }: CanvasNode) {
        this.edit(() => {
            this.nodes.set(id, new Y.Map<unknown>(Object.entries({ position, width, height, ...data })));
        });
    }

    addEdge({ id, source, target, sourceHandle, targetHandle, data }: CanvasEdge) {
        this.edit(() => {
            if (!this.nodes.has(source) || !this.nodes.has(target)) return;
            const edge = new Y.Map<unknown>(Object.entries({ source, target }));
            if (sourceHandle) edge.set('sourceHandle', sourceHandle);
            if (targetHandle) edge.set('targetHandle', targetHandle);
            if (data.label !== undefined) edge.set('label', data.label);
            this.edges.set(id, edge);
        });
    }

    moveNodes(positions: ReadonlyMap<string, CanvasPosition>) {
        this.edit(() => {
            for (const [id, position] of positions) {
                const node = this.nodes.get(id);
                if (node instanceof Y.Map) setPosition(node, position);
            }
        });
    }

    resizeNode(id: string, position: CanvasPosition, width: number, height: number) {
        this.edit(() => {
            const node = this.nodes.get(id);
            if (!(node instanceof Y.Map)) return;
            setPosition(node, position);
            if (node.get('width') !== width) node.set('width', width);
            if (node.get('height') !== height) node.set('height', height);
        });
    }

    setNodeLabel(id: string, label: string) {
        this.setNodeField(id, 'label', label);
    }

    setNodeColor(id: string, color: NodeColor) {
        this.setNodeField(id, 'color', color);
    }

    private setNodeField(id: string, field: 'label' | 'color', value: string) {
        this.edit(() => {
            const node = this.nodes.get(id);
            if (node instanceof Y.Map && node.get(field) !== value) node.set(field, value);
        }, field === 'label' ? id : undefined);
    }

    setEdgeLabel(id: string, label: string) {
        this.edit(() => {
            const edge = this.edges.get(id);
            if (!(edge instanceof Y.Map) || edge.get('label') === label) return;
            if (label) edge.set('label', label);
            else edge.delete('label');
        });
    }

    remove(nodeIds: ReadonlySet<string>, edgeIds: ReadonlySet<string>) {
        this.edit(() => {
            for (const id of nodeIds) this.nodes.delete(id);
            for (const [id, edge] of this.edges) {
                if (edgeIds.has(id) || (edge instanceof Y.Map && (nodeIds.has(edge.get('source')) || nodeIds.has(edge.get('target'))))) {
                    this.edges.delete(id);
                }
            }
        });
    }
}
