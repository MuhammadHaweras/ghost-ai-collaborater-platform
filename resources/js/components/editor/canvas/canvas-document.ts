import * as Y from 'yjs';
import { isCanvasPosition, isNodeColor, isNodeHandle, isNodeShape, type CanvasEdge, type CanvasGraph, type CanvasNode, type CanvasPosition, type NodeColor } from '@/types/canvas';

function isDimension(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export class CanvasDocument {
    private readonly nodes: Y.Map<unknown>;
    private readonly edges: Y.Map<unknown>;
    private readonly document: Y.Doc;

    constructor(document: Y.Doc) {
        this.document = document;
        this.nodes = document.getMap('nodes');
        this.edges = document.getMap('edges');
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

    get hasContent(): boolean {
        return this.nodes.size > 0 || this.edges.size > 0;
    }

    replaceGraph({ nodes, edges }: CanvasGraph) {
        this.document.transact(() => {
            this.edges.clear();
            this.nodes.clear();
            for (const node of nodes) this.addNode(node);
            for (const edge of edges) this.addEdge(edge);
        });
    }

    addNode({ id, position, width, height, data }: CanvasNode) {
        this.document.transact(() => {
            this.nodes.set(id, new Y.Map<unknown>(Object.entries({ position, width, height, ...data })));
        });
    }

    addEdge({ id, source, target, sourceHandle, targetHandle, data }: CanvasEdge) {
        this.document.transact(() => {
            if (!this.nodes.has(source) || !this.nodes.has(target)) return;
            const edge = new Y.Map<unknown>(Object.entries({ source, target }));
            if (sourceHandle) edge.set('sourceHandle', sourceHandle);
            if (targetHandle) edge.set('targetHandle', targetHandle);
            if (data.label !== undefined) edge.set('label', data.label);
            this.edges.set(id, edge);
        });
    }

    moveNodes(positions: ReadonlyMap<string, CanvasPosition>) {
        this.document.transact(() => {
            for (const [id, position] of positions) {
                const node = this.nodes.get(id);
                if (node instanceof Y.Map) node.set('position', position);
            }
        });
    }

    resizeNode(id: string, position: CanvasPosition, width: number, height: number) {
        this.document.transact(() => {
            const node = this.nodes.get(id);
            if (!(node instanceof Y.Map)) return;
            node.set('position', position);
            node.set('width', width);
            node.set('height', height);
        });
    }

    setNodeLabel(id: string, label: string) {
        this.setNodeField(id, 'label', label);
    }

    setNodeColor(id: string, color: NodeColor) {
        this.setNodeField(id, 'color', color);
    }

    private setNodeField(id: string, field: 'label' | 'color', value: string) {
        this.document.transact(() => {
            const node = this.nodes.get(id);
            if (node instanceof Y.Map) node.set(field, value);
        });
    }

    setEdgeLabel(id: string, label: string) {
        this.document.transact(() => {
            const edge = this.edges.get(id);
            if (!(edge instanceof Y.Map)) return;
            if (label) edge.set('label', label);
            else edge.delete('label');
        });
    }

    remove(nodeIds: ReadonlySet<string>, edgeIds: ReadonlySet<string>) {
        this.document.transact(() => {
            for (const id of nodeIds) this.nodes.delete(id);
            for (const [id, edge] of this.edges) {
                if (edgeIds.has(id) || (edge instanceof Y.Map && (nodeIds.has(edge.get('source')) || nodeIds.has(edge.get('target'))))) {
                    this.edges.delete(id);
                }
            }
        });
    }
}
