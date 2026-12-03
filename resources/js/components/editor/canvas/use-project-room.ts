import { HocuspocusProvider } from '@hocuspocus/provider';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Doc } from 'yjs';
import { projectRequest } from '@/lib/project-request';
import { isCanvasPosition, type CanvasGraph, type CanvasPosition } from '@/types/canvas';
import type { ProjectAiSignal } from '../use-project-ai';
import { CanvasDocument, type CanvasHistory } from './canvas-document';

export type RoomStatus = 'connecting' | 'synced' | 'disconnected' | 'access-denied' | 'load-failed';
export type CanvasSaveStatus = 'saving' | 'saved' | 'failed';

interface SaveStatusMessage {
    revision: number;
    state: CanvasSaveStatus;
    request?: number;
}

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
const aiEvents = new Map<string, ProjectAiSignal>(
    (['design-run-changed', 'chat-messages-changed', 'spec-run-changed', 'specs-changed'] as const)
        .map((type) => [JSON.stringify({ type }), type]),
);
class AccessDenied extends Error {}

function readSaveStatus(payload: string): SaveStatusMessage | null {
    try {
        const value: unknown = JSON.parse(payload);
        if (typeof value === 'object' && value !== null
            && 'type' in value && value.type === 'canvas-save-status'
            && 'state' in value && (value.state === 'saving' || value.state === 'saved' || value.state === 'failed')
            && 'revision' in value && typeof value.revision === 'number' && Number.isSafeInteger(value.revision)) {
            return {
                revision: value.revision,
                state: value.state,
                request: 'request' in value && typeof value.request === 'number' ? value.request : undefined,
            };
        }
    } catch {
        // The room protocol may carry other stateless messages.
    }
    return null;
}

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

export function useProjectRoom(tokenUrl: string, memberId: string, memberName: string, onAiSignal: (signal: ProjectAiSignal) => void) {
    const [status, setStatus] = useState<RoomStatus>('connecting');
    const [saveStatus, setSaveStatus] = useState<CanvasSaveStatus>('saving');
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
        let confirmedSaveStatus: SaveStatusMessage | null = null;
        let awaitingSaveStatus = true;
        let saveStatusRequest = 0;

        syncedDocumentRef.current = () => !lifetime.signal.aborted && !authFailure
            && provider?.synced && provider.isAuthenticated
            && provider.configuration.websocketProvider.status === 'connected' ? canvas : null;

        setDocument(canvas);
        setGraph(emptyGraph);
        setCursors([]);
        setSaveStatus('saving');

        function updateSaveStatus() {
            if (lifetime.signal.aborted) return;
            const serverState = confirmedSaveStatus?.state;
            setSaveStatus(serverState === 'failed' ? 'failed'
                : !awaitingSaveStatus && !provider?.hasUnsyncedChanges && serverState === 'saved' ? 'saved' : 'saving');
        }

        function requestSaveStatus() {
            if (lifetime.signal.aborted || authFailure || !provider?.synced || !provider.isAuthenticated) return;
            awaitingSaveStatus = true;
            provider.sendStateless(`canvas-save-status:${++saveStatusRequest}`);
            updateSaveStatus();
        }

        function observeRemoteUpdate(_update: Uint8Array, origin: unknown) {
            if (origin === provider && confirmedSaveStatus?.state === 'saved' && !awaitingSaveStatus) {
                requestSaveStatus();
            }
        }

        doc.on('update', observeRemoteUpdate);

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
                    onOpen: () => {
                        confirmedSaveStatus = null;
                        awaitingSaveStatus = true;
                        updateSaveStatus();
                    },
                    onStatus: ({ status: socketStatus }) => {
                        if (lifetime.signal.aborted || authFailure) return;
                        if (socketStatus === 'disconnected') {
                            awaitingSaveStatus = true;
                            updateSaveStatus();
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
                        requestSaveStatus();
                        onAiSignal('room-synced');
                    },
                    onUnsyncedChanges: ({ number }) => {
                        if (number > 0) {
                            awaitingSaveStatus = true;
                            updateSaveStatus();
                        } else {
                            // Ask after the sync acknowledgement so an earlier save cannot clear a newer edit.
                            requestSaveStatus();
                        }
                    },
                    onStateless: ({ payload }) => {
                        if (lifetime.signal.aborted || authFailure) return;
                        const aiEvent = aiEvents.get(payload);
                        if (aiEvent) {
                            onAiSignal(aiEvent);
                            return;
                        }
                        const message = readSaveStatus(payload);
                        if (!message || (message.request !== undefined && message.request !== saveStatusRequest)) return;
                        if (message.request !== undefined) awaitingSaveStatus = false;
                        if (message.revision >= (confirmedSaveStatus?.revision ?? 0)) confirmedSaveStatus = message;
                        updateSaveStatus();
                    },
                    onAuthenticationFailed: ({ reason }) => {
                        if (lifetime.signal.aborted) return;
                        authFailure ??= reason === 'canvas-restore-failed' ? 'load-failed' : 'access-denied';
                        setStatus(authFailure);
                        if (authFailure === 'load-failed') setSaveStatus('failed');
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
            doc.off('update', observeRemoteUpdate);
            if (refreshCursors) provider?.awareness?.off('change', refreshCursors);
            provider?.awareness?.setLocalState(null);
            provider?.destroy();
            doc.destroy();
        };
    }, [tokenUrl, memberId, memberName, onAiSignal]);

    const publishCursor = useCallback((position: CanvasPosition | null) => {
        providerRef.current?.setAwarenessField('cursor', position);
    }, []);

    const getSyncedDocument = useCallback(() => syncedDocumentRef.current?.() ?? null, []);

    return {
        status, saveStatus, document, graph, history, cursors, publishCursor,
        retry: () => retryRef.current?.(),
        getSyncedDocument,
    };
}
