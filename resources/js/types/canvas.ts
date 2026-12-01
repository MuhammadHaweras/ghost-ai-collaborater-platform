export const NODE_SHAPES = {
    rectangle: { label: 'Rectangle', width: 168, height: 84 },
    diamond: { label: 'Diamond', width: 160, height: 120 },
    circle: { label: 'Circle', width: 108, height: 108 },
    pill: { label: 'Pill', width: 168, height: 64 },
    cylinder: { label: 'Cylinder', width: 132, height: 112 },
    hexagon: { label: 'Hexagon', width: 160, height: 100 },
} as const;

export const NODE_COLORS = {
    neutral: { label: 'Neutral', fill: '#1F1F1F', text: '#EDEDED' },
    blue: { label: 'Blue', fill: '#10233D', text: '#52A8FF' },
    purple: { label: 'Purple', fill: '#2E1938', text: '#BF7AF0' },
    orange: { label: 'Orange', fill: '#331B00', text: '#FF990A' },
    red: { label: 'Red', fill: '#3C1618', text: '#FF6166' },
    pink: { label: 'Pink', fill: '#3A1726', text: '#F75F8F' },
    green: { label: 'Green', fill: '#0F2E18', text: '#62C073' },
    teal: { label: 'Teal', fill: '#062822', text: '#0AC7B4' },
} as const;

export const DEFAULT_NODE_COLOR = 'neutral';
export const NODE_HANDLES = ['top', 'right', 'bottom', 'left'] as const;

export type NodeShape = keyof typeof NODE_SHAPES;
export type NodeColor = keyof typeof NODE_COLORS;
export type NodeHandle = (typeof NODE_HANDLES)[number];

export interface CanvasPosition {
    x: number;
    y: number;
}

export interface CanvasNode {
    id: string;
    position: CanvasPosition;
    width: number;
    height: number;
    data: {
        label: string;
        shape: NodeShape;
        color: NodeColor;
    };
}

export interface CanvasEdge {
    id: string;
    source: string;
    target: string;
    sourceHandle?: NodeHandle;
    targetHandle?: NodeHandle;
    data: {
        label?: string;
    };
}

export interface CanvasGraph {
    nodes: CanvasNode[];
    edges: CanvasEdge[];
}

export function isCanvasPosition(value: unknown): value is CanvasPosition {
    return typeof value === 'object' && value !== null && 'x' in value && 'y' in value
        && typeof value.x === 'number' && Number.isFinite(value.x)
        && typeof value.y === 'number' && Number.isFinite(value.y);
}

export function isNodeShape(value: unknown): value is NodeShape {
    return typeof value === 'string' && Object.hasOwn(NODE_SHAPES, value);
}

export function isNodeColor(value: unknown): value is NodeColor {
    return typeof value === 'string' && Object.hasOwn(NODE_COLORS, value);
}

export function isNodeHandle(value: unknown): value is NodeHandle {
    return NODE_HANDLES.some((handle) => handle === value);
}
