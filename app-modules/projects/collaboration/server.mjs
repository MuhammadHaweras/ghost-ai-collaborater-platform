import { createHmac, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { Server } from '@hocuspocus/server';
import { applyUpdate, encodeStateAsUpdate } from 'yjs';
import { DESIGN_MARKERS, designRequestHandler, validateClientUpdate } from './design.mjs';

function createSnapshotClient(url, secret) {
    const baseUrl = URL.parse(url);
    if (!baseUrl || !['http:', 'https:'].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password) {
        throw new Error('COLLABORATION_LARAVEL_URL must be a Laravel HTTP or HTTPS URL.');
    }
    if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32) {
        throw new Error('COLLABORATION_SNAPSHOT_SECRET must be a shared secret of at least 32 bytes.');
    }

    return async (documentName, snapshot) => {
        const projectId = documentName.slice('project:'.length);
        const endpoint = new URL(`/internal/projects/${projectId}/canvas-snapshot`, baseUrl);
        const response = await fetch(endpoint, {
            method: snapshot ? 'PUT' : 'GET',
            headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${secret}`,
                ...(snapshot && { 'Content-Type': 'application/json' }),
            },
            body: snapshot && JSON.stringify(snapshot),
            redirect: 'error',
            signal: AbortSignal.timeout(15_000),
        });

        if (response.status === 204) return;
        if (!snapshot && response.status === 200) return response.json();
        await response.body?.cancel();
        throw new Error(`Laravel returned HTTP ${response.status}.`);
    };
}

function statusMessage(room, request) {
    return JSON.stringify({ type: 'canvas-save-status', state: room.status, revision: room.revision, request });
}

export function createCollaborationServer({
    secret, snapshotUrl, snapshotSecret, designSecret, address = '127.0.0.1', port = 1234,
    debounce = 750, maxDebounce = 5_000, retryDelay = 500, maxRetryDelay = 5_000,
    stopOnSignals = false, quiet = false,
}) {
    if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32) {
        throw new Error('COLLABORATION_SECRET must be a shared secret of at least 32 bytes.');
    }

    const snapshots = createSnapshotClient(snapshotUrl, snapshotSecret);
    const rooms = new WeakMap();

    function setSaveStatus(document, room, status) {
        if (room.status === status) return;
        room.status = status;
        document.broadcastStateless(statusMessage(room));
    }

    return new Server({
        address,
        port,
        stopOnSignals,
        quiet,
        unloadImmediately: true,
        debounce,
        maxDebounce,
        onRequest: designRequestHandler(designSecret || undefined, rooms),
        async beforeSync({ type, payload, document }) {
            if (type === 1 || type === 2) validateClientUpdate(document, payload);
        },
        async onAuthenticate({ documentName, token }) {
            const match = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(token);
            if (!match || !/^project:[1-9]\d*$/.test(documentName)) throw new Error('Room access denied.');

            const [, payload, signature] = match;
            const expected = createHmac('sha256', secret).update(payload).digest('base64url');
            if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new Error('Room access denied.');

            const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
            if (claims?.doc !== documentName || typeof claims.sub !== 'string' || !/^[1-9]\d*$/.test(claims.sub)
                || !Number.isSafeInteger(claims.exp) || claims.exp <= Math.floor(Date.now() / 1000)) {
                throw new Error('Room access denied.');
            }

            return { memberId: claims.sub };
        },
        async onLoadDocument({ documentName, document }) {
            try {
                const snapshot = await snapshots(documentName);
                if (snapshot !== undefined) {
                    if (snapshot?.version !== 1 || typeof snapshot.update !== 'string' || Object.keys(snapshot).length !== 2) {
                        throw new Error('Invalid snapshot envelope.');
                    }
                    const update = Buffer.from(snapshot.update, 'base64');
                    if (update.length < 2 || update.toString('base64') !== snapshot.update) {
                        throw new Error('Invalid snapshot encoding.');
                    }
                    applyUpdate(document, update);
                    if (document.store.pendingStructs || document.store.pendingDs) {
                        throw new Error('The snapshot is missing Yjs history.');
                    }
                }
            } catch (error) {
                throw Object.assign(new Error(`Could not restore ${documentName}: ${error.message}`), {
                    reason: 'canvas-restore-failed',
                });
            }

            const room = {
                revision: 0, savedRevision: 0, status: 'saved', retryTimer: null, failures: 0,
                savedRuns: new Set(document.getMap(DESIGN_MARKERS).keys()),
            };
            rooms.set(document, room);
            document.on('update', () => {
                room.revision += 1;
                if (!room.retryTimer) setSaveStatus(document, room, 'saving');
            });
        },
        async connected({ connection }) {
            connection.sendStateless(statusMessage(rooms.get(connection.document)));
        },
        async onStateless({ connection, payload }) {
            const match = /^canvas-save-status:([1-9]\d{0,14})$/.exec(payload);
            if (match) connection.sendStateless(statusMessage(rooms.get(connection.document), Number(match[1])));
        },
        async onStoreDocument(payload) {
            const { documentName, document, instance } = payload;
            const room = rooms.get(document);
            if (room.savedRevision === room.revision || room.retryTimer) return;

            const revision = room.revision;
            const update = Buffer.from(encodeStateAsUpdate(document)).toString('base64');
            const savedRuns = new Set(document.getMap(DESIGN_MARKERS).keys());
            setSaveStatus(document, room, 'saving');

            try {
                await snapshots(documentName, { version: 1, update });
            } catch (error) {
                room.failures += 1;
                const backoff = Math.min(maxRetryDelay, retryDelay * 2 ** (room.failures - 1));
                room.retryTimer = setTimeout(() => {
                    room.retryTimer = null;
                    instance.storeDocumentHooks(document, payload, true);
                }, backoff);
                console.error(`Could not save ${documentName} revision ${revision}: ${error.message}`);
                setSaveStatus(document, room, 'failed');
                return;
            }

            room.failures = 0;
            room.savedRevision = revision;
            room.savedRuns = savedRuns;
            if (room.savedRevision === room.revision) {
                document.flush();
                setSaveStatus(document, room, 'saved');
            }
        },
        async beforeUnloadDocument({ document }) {
            const room = rooms.get(document);
            // The retry keeps the merged document alive even when its last client leaves.
            if (room.savedRevision !== room.revision) throw new Error();
        },
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const server = createCollaborationServer({
        secret: process.env.COLLABORATION_SECRET,
        snapshotUrl: process.env.COLLABORATION_LARAVEL_URL || 'http://127.0.0.1:8000',
        snapshotSecret: process.env.COLLABORATION_SNAPSHOT_SECRET,
        designSecret: process.env.COLLABORATION_DESIGN_SECRET,
        address: process.env.COLLABORATION_HOST,
        port: process.env.COLLABORATION_PORT ? Number(process.env.COLLABORATION_PORT) : undefined,
        stopOnSignals: true,
    });

    await server.listen();
}
