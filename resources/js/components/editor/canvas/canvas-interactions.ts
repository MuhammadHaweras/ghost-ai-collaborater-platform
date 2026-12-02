import type { Node, Edge, ResizeParams } from '@xyflow/react';
import { createContext, useContext } from 'react';
import type { CanvasEdge, CanvasNode, NodeColor } from '@/types/canvas';

export type FlowNode = Node<CanvasNode['data'], 'shape'>;
export type FlowEdge = Edge<CanvasEdge['data'], 'connection'>;

interface CanvasInteractions {
    canEdit: boolean;
    changeNodeLabel: (id: string, label: string) => void;
    finishNodeLabelEdit: () => void;
    changeNodeColor: (id: string, color: NodeColor) => void;
    resizeNode: (id: string, size: ResizeParams) => void;
    changeEdgeLabel: (id: string, label: string) => void;
}

export const CanvasInteractionsContext = createContext<CanvasInteractions | null>(null);

export function useCanvasInteractions() {
    const interactions = useContext(CanvasInteractionsContext);
    if (!interactions) throw new Error('Canvas interactions require an active workspace.');
    return interactions;
}
