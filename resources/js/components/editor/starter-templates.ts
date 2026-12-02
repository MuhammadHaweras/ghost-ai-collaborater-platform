import { NODE_SHAPES, type CanvasEdge, type CanvasGraph, type CanvasNode, type NodeColor, type NodeHandle, type NodeShape } from '@/types/canvas';

type Immutable<T> = { readonly [Key in keyof T]: Immutable<T[Key]> };

export interface CanvasTemplate {
    readonly id: string;
    readonly name: string;
    readonly description: string;
    readonly graph: Immutable<CanvasGraph>;
}

function node(id: string, label: string, shape: NodeShape, color: NodeColor, x: number, y: number): CanvasNode {
    const { width, height } = NODE_SHAPES[shape];
    return { id, position: { x, y }, width, height, data: { label, shape, color } };
}

function edge(source: string, target: string, sourceHandle: NodeHandle, targetHandle: NodeHandle, label?: string): CanvasEdge {
    return { id: `${source}-${target}`, source, target, sourceHandle, targetHandle, data: { label } };
}

export const CANVAS_TEMPLATES: readonly CanvasTemplate[] = [
    {
        id: 'microservices',
        name: 'Microservices',
        description: 'Route client requests through an API gateway to independent services and a service-owned database.',
        graph: {
            nodes: [
                node('client', 'Web client', 'hexagon', 'blue', 0, 101),
                node('gateway', 'API gateway', 'diamond', 'purple', 212, 91),
                node('orders', 'Orders API', 'pill', 'teal', 430, 42),
                node('identity', 'Identity API', 'pill', 'teal', 430, 196),
                node('orders-db', 'Orders DB', 'cylinder', 'orange', 656, 18),
            ],
            edges: [
                edge('client', 'gateway', 'right', 'left', 'HTTPS'),
                edge('gateway', 'orders', 'top', 'left'),
                edge('gateway', 'identity', 'bottom', 'left'),
                edge('orders', 'orders-db', 'right', 'left', 'SQL'),
            ],
        },
    },
    {
        id: 'ci-cd-pipeline',
        name: 'CI/CD Pipeline',
        description: 'Build and test each commit, publish the artifact, then promote it to deployment after approval.',
        graph: {
            nodes: [
                node('commit', 'Commit', 'hexagon', 'blue', 12, 30),
                node('build', 'Build', 'rectangle', 'purple', 224, 38),
                node('tests', 'Run tests', 'pill', 'teal', 444, 48),
                node('artifact', 'Artifact registry', 'cylinder', 'orange', 462, 210),
                node('approval', 'Approval', 'diamond', 'pink', 228, 206),
                node('deploy', 'Deploy', 'hexagon', 'green', 12, 216),
            ],
            edges: [
                edge('commit', 'build', 'right', 'left'),
                edge('build', 'tests', 'right', 'left'),
                edge('tests', 'artifact', 'bottom', 'top', 'Passed'),
                edge('artifact', 'approval', 'left', 'right'),
                edge('approval', 'deploy', 'left', 'right', 'Approved'),
            ],
        },
    },
    {
        id: 'event-driven-system',
        name: 'Event-Driven System',
        description: 'Publish events to a shared broker so consumers can process them independently.',
        graph: {
            nodes: [
                node('producer', 'Orders API', 'pill', 'blue', -32, 104),
                node('broker', 'Event broker', 'rectangle', 'purple', 204, 94),
                node('worker', 'Fulfillment', 'pill', 'teal', 456, 8),
                node('analytics', 'Analytics', 'pill', 'green', 456, 104),
                node('dead-letter', 'Dead-letter queue', 'cylinder', 'red', 474, 200),
            ],
            edges: [
                edge('producer', 'broker', 'right', 'left', 'Order placed'),
                edge('broker', 'worker', 'top', 'left'),
                edge('broker', 'analytics', 'right', 'left'),
                edge('broker', 'dead-letter', 'bottom', 'left', 'Delivery failed'),
            ],
        },
    },
];

export function materializeTemplateGraph({ graph }: CanvasTemplate): CanvasGraph {
    const nodeIds = new Map<string, string>();
    const nodes = graph.nodes.map((node) => {
        const id = crypto.randomUUID();
        nodeIds.set(node.id, id);
        return { ...node, id, position: { ...node.position }, data: { ...node.data } };
    });
    const edges = graph.edges.map((edge) => {
        const source = nodeIds.get(edge.source);
        const target = nodeIds.get(edge.target);
        if (!source || !target) throw new Error(`Missing endpoint for template edge ${edge.id}.`);

        return { ...edge, id: crypto.randomUUID(), source, target, data: { ...edge.data } };
    });
    return { nodes, edges };
}
