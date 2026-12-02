import { HocuspocusProvider } from '@hocuspocus/provider';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Doc } from 'yjs';
import { projectRequest } from '@/lib/project-request';
import { isCanvasPosition, type CanvasGraph, type CanvasPosition } from '@/types/canvas';
import { CanvasDocument, type CanvasHistory } from './canvas-document';

export type RoomStatus = 'connecting' | 'synced' | 'disconnected' | 'access-denied';

interface RoomCredential {
    document: string;
    token: string;
    url: string;
}

interface RoomCursor {
    clientId: number;
    name: string;
    hue: number;
    position: CanvasPosition;
}

const emptyGraph: CanvasGraph = { nodes: [], edges: [] };
class AccessDenied extends Error {}

async function requestCredential(url: string, signal: AbortSignal): Promise<RoomCredential> {
    const response = await projectRequest(url, { method: 'POST', signal });
    if ([401, 403, 404, 419].includes(response.status)) throw new AccessDenied();
    if (!response.ok) throw new Error('Could not obtain a room credential.');

    const result: unknown = await response.json();
    if (typeof result !== 'object' || result === null
        || !('document' in result) || typeof result.document !== 'string' || !/^project:[1-9]\d*$/.test(result.document)
        || !('token' in result) || typeof result.token !== 'string'
        || !('url' in result) || typeof result.url !== 'string' || !/^wss?:\/\//.test(result.url)) {
        throw new Error('Invalid room credentials.');
    }

    return { document: result.document, token: result.token, url: result.url };
}

function readCursors(provider: HocuspocusProvider): RoomCursor[] {
    const cursors: RoomCursor[] = [];
    for (const [clientId, state] of provider.awareness?.getStates() ?? []) {
        if (clientId === provider.document.clientID) continue;
        const member: unknown = state.member;
        if (!isCanvasPosition(state.cursor) || typeof member !== 'object' || member === null
            || !('name' in member) || typeof member.name !== 'string'
            || !('hue' in member) || typeof member.hue !== 'number' || !Number.isInteger(member.hue) || member.hue < 0 || member.hue >= 360) continue;

        cursors.push({ clientId, name: member.name.slice(0, 255), hue: member.hue, position: state.cursor });
    }
    return cursors;
}

export function useProjectRoom(tokenUrl: string, memberId: string, memberName: string) {
    const [status, setStatus] = useState<RoomStatus>('connecting');
    const [document, setDocument] = useState<CanvasDocument | null>(null);
    const [graph, setGraph] = useState<CanvasGraph>(emptyGraph);
    const [history, setHistory] = useState<CanvasHistory>({ canUndo: false, canRedo: false });
    const [cursors, setCursors] = useState<RoomCursor[]>([]);
    const providerRef = useRef<HocuspocusProvider | null>(null);
    const retryRef = useRef<(() => void) | null>(null);
    const syncedDocumentRef = useRef<(() => CanvasDocument | null) | null>(null);

    useEffect(() => {
        const lifetime = new AbortController();
        const doc = new Doc();
        const canvas = new CanvasDocument(doc);
        const unsubscribe = canvas.subscribe(setGraph);
        const unsubscribeHistory = canvas.subscribeHistory(setHistory);
        const hue = Array.from(memberId).reduce((color, digit) => (color * 31 + digit.charCodeAt(0)) % 360, 0);
        let provider: HocuspocusProvider | null = null;
        let refreshCursors: (() => void) | undefined;
        let starting = false;
        let authFailure: RoomStatus | null = null;
        let hasConnected = false;

        syncedDocumentRef.current = () => !lifetime.signal.aborted && !authFailure
            && provider?.synced && provider.isAuthenticated
            && provider.configuration.websocketProvider.status === 'connected' ? canvas : null;

        setDocument(canvas);
        setGraph(emptyGraph);
        setCursors([]);

        function fail(error: unknown) {
            if (lifetime.signal.aborted) return;
            authFailure = error instanceof AccessDenied ? 'access-denied' : 'disconnected';
            setStatus(authFailure);
        }

        async function start() {
            if (starting || lifetime.signal.aborted) return;
            starting = true;
            authFailure = null;
            setStatus('connecting');

            try {
                if (provider) {
                    await provider.configuration.websocketProvider.connect();
                    return;
                }

                const credential = await requestCredential(tokenUrl, lifetime.signal);
                if (lifetime.signal.aborted) return;
                let firstToken: string | null = credential.token;
                const firstTokenReceivedAt = Date.now();

                provider = new HocuspocusProvider({
                    url: credential.url,
                    name: credential.document,
                    document: doc,
                    token: async () => {
                        if (firstToken) {
                            const token = firstToken;
                            firstToken = null;
                            if (Date.now() - firstTokenReceivedAt < 60_000) return token;
                        }
                        try {
                            return (await requestCredential(tokenUrl, lifetime.signal)).token;
                        } catch (error) {
                            fail(error);
                            throw error;
                        }
                    },
                    onStatus: ({ status: socketStatus }) => {
                        if (lifetime.signal.aborted || authFailure) return;
                        if (socketStatus === 'disconnected') {
                            setStatus('disconnected');
                            setCursors([]);
                        } else if (socketStatus === 'connecting' && !hasConnected) {
                            setStatus('connecting');
                        }
                    },
                    onSynced: ({ state }) => {
                        if (!state || lifetime.signal.aborted || authFailure) return;
                        hasConnected = true;
                        setStatus('synced');
                    },
                    onAuthenticationFailed: () => {
                        if (lifetime.signal.aborted) return;
                        authFailure ??= 'access-denied';
                        setStatus(authFailure);
                        setCursors([]);
                        provider?.configuration.websocketProvider.disconnect();
                    },
                });
                providerRef.current = provider;
                provider.setAwarenessField('member', { name: memberName, hue });
                refreshCursors = () => {
                    if (provider && !lifetime.signal.aborted) setCursors(readCursors(provider));
                };
                provider.awareness?.on('change', refreshCursors);
            } catch (error) {
                fail(error);
            } finally {
                starting = false;
            }
        }

        retryRef.current = () => void start();
        void start();

        return () => {
            lifetime.abort();
            retryRef.current = null;
            providerRef.current = null;
            syncedDocumentRef.current = null;
            unsubscribe();
            unsubscribeHistory();
            if (refreshCursors) provider?.awareness?.off('change', refreshCursors);
            provider?.awareness?.setLocalState(null);
            provider?.destroy();
            doc.destroy();
        };
    }, [tokenUrl, memberId, memberName]);

    const publishCursor = useCallback((position: CanvasPosition | null) => {
        providerRef.current?.setAwarenessField('cursor', position);
    }, []);

    const getSyncedDocument = useCallback(() => syncedDocumentRef.current?.() ?? null, []);

    return {
        status, document, graph, history, cursors, publishCursor,
        retry: () => retryRef.current?.(),
        getSyncedDocument,
    };
}
