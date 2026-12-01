import { createHmac, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { Server } from '@hocuspocus/server';
import { applyUpdate, encodeStateAsUpdate } from 'yjs';

export function createCollaborationServer({ secret, address = '127.0.0.1', port = 1234, stopOnSignals = false, quiet = false }) {
    if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32) {
        throw new Error('COLLABORATION_SECRET must be a shared secret of at least 32 bytes.');
    }

    const rooms = new Map();

    return new Server({
        address,
        port,
        stopOnSignals,
        quiet,
        unloadImmediately: true,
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
            const update = rooms.get(documentName);
            if (update) applyUpdate(document, update);
        },
        async onStoreDocument({ documentName, document }) {
            rooms.set(documentName, encodeStateAsUpdate(document));
        },
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const server = createCollaborationServer({
        secret: process.env.COLLABORATION_SECRET,
        address: process.env.COLLABORATION_HOST,
        port: process.env.COLLABORATION_PORT ? Number(process.env.COLLABORATION_PORT) : undefined,
        stopOnSignals: true,
    });

    await server.listen();
}
