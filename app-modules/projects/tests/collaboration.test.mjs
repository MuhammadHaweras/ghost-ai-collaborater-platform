import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { registerHooks } from 'node:module';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { Doc } from 'yjs';
import { createCollaborationServer } from '../collaboration/server.mjs';

const typesUrl = new URL('../../../resources/js/types/canvas.ts', import.meta.url);
const aliases = registerHooks({
    resolve(specifier, context, nextResolve) {
        return nextResolve(specifier === '@/types/canvas' ? typesUrl.href : specifier, context);
    },
});
const { CanvasDocument } = await import('../../../resources/js/components/editor/canvas/canvas-document.ts');
const { CANVAS_TEMPLATES, materializeTemplateGraph } = await import('../../../resources/js/components/editor/starter-templates.ts');
aliases.deregister();

const secret = 'test-only-collaboration-secret-at-least-32-bytes';
const snapshotSecret = 'test-only-snapshot-secret-at-least-32-bytes';
const snapshots = new Map();
const writes = new Map();
const onWrite = new Map();
const snapshotServer = createServer(async (request, response) => {
    if (request.headers.authorization !== `Bearer ${snapshotSecret}`) {
        response.writeHead(401).end();
        return;
    }
    const match = /^\/internal\/projects\/([1-9]\d*)\/canvas-snapshot$/.exec(request.url);
    if (!match) {
        response.writeHead(404).end();
        return;
    }
    const name = `project:${match[1]}`;
    if (request.method === 'GET') {
        const snapshot = snapshots.get(name);
        if (!snapshot) response.writeHead(204).end();
        else response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(snapshot));
        return;
    }

    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const snapshot = JSON.parse(Buffer.concat(chunks));
    const attempts = writes.get(name) ?? [];
    attempts.push(snapshot);
    writes.set(name, attempts);
    const status = await onWrite.get(name)?.(attempts.length) ?? 204;
    if (status === 204) snapshots.set(name, snapshot);
    response.writeHead(status).end();
});

let server;
let url;

function makeCollaboration(options = {}) {
    return createCollaborationServer({
        secret, snapshotSecret, snapshotUrl: `http://127.0.0.1:${snapshotServer.address().port}`,
        port: 0, quiet: true, debounce: 90, maxDebounce: 240, retryDelay: 180, ...options,
    });
}

before(async () => {
    snapshotServer.listen(0, '127.0.0.1');
    await once(snapshotServer, 'listening');
    server = makeCollaboration();
    await server.listen();
    url = `ws://127.0.0.1:${server.address.port}`;
});

after(async () => {
    await server.destroy();
    snapshotServer.close();
});

function credential(document, { expires = Math.floor(Date.now() / 1000) + 120, memberId = '1', key = secret } = {}) {
    const payload = Buffer.from(JSON.stringify({ sub: memberId, doc: document, exp: expires })).toString('base64url');
    const signature = createHmac('sha256', key).update(payload).digest('base64url');
    return `${payload}.${signature}`;
}

function connect(testContext, name, options = {}) {
    const document = new Doc();
    const canvas = new CanvasDocument(document);
    const saveStates = [];
    const provider = new HocuspocusProvider({
        url, name, document, token: credential(name),
        onStateless: ({ payload }) => saveStates.push(JSON.parse(payload)),
        ...options,
    });
    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        provider.destroy();
        document.destroy();
    };
    testContext.after(close);
    return { provider, document, canvas, close, saveStates };
}

async function eventually(condition, message) {
    for (let attempt = 0; attempt < 150; attempt += 1) {
        if (condition()) return;
        await delay(20);
    }
    assert.ok(condition(), message);
}

function node(id = randomUUID()) {
    return {
        id, position: { x: 20, y: 30 }, width: 120, height: 84,
        data: { label: '', shape: 'rectangle', color: 'neutral' },
    };
}

test('autosave debounces merged edits, serializes writes, and acknowledges the latest revision', { timeout: 12000 }, async (t) => {
    const name = 'project:601';
    const firstWrite = Promise.withResolvers();
    const secondWrite = Promise.withResolvers();
    onWrite.set(name, (attempt) => attempt === 1 ? firstWrite.promise : secondWrite.promise);
    t.after(() => {
        firstWrite.resolve(204);
        secondWrite.resolve(204);
        onWrite.delete(name);
    });
    const owner = connect(t, name);
    const member = connect(t, name, { token: credential(name, { memberId: '2' }) });
    await eventually(() => [owner, member].every(({ provider, saveStates }) => provider.synced && saveStates.at(-1)?.state === 'saved'), 'both clients receive the clean room status');
    const source = node();
    const target = node();
    owner.canvas.addNode(source);
    member.canvas.addNode(target);
    await eventually(() => member.canvas.snapshot().nodes.length === 2 && owner.saveStates.at(-1)?.state === 'saving', 'edits merge and mark the room dirty');
    assert.equal(writes.has(name), false);
    await eventually(() => writes.get(name)?.length === 1, 'the debounce starts one write');

    member.canvas.setNodeLabel(target.id, 'Newest edit');
    await eventually(() => owner.canvas.snapshot().nodes.some(({ data }) => data.label === 'Newest edit'), 'the second edit arrives during the write');
    await delay(110);
    assert.equal(writes.get(name).length, 1);

    firstWrite.resolve(204);
    await eventually(() => writes.get(name)?.length === 2, 'a newer revision follows the first write');
    assert.equal(owner.saveStates.at(-1).state, 'saving');
    assert.equal(member.saveStates.at(-1).state, 'saving');

    secondWrite.resolve(204);
    await eventually(() => [owner, member].every(({ saveStates }) => saveStates.at(-1)?.state === 'saved'), 'both clients receive the final acknowledgement');
    assert.equal(owner.saveStates.at(-1).revision, 3);
    member.provider.sendStateless('canvas-save-status:17');
    await eventually(() => member.saveStates.at(-1)?.request === 17, 'a status request receives the latest room revision');
    assert.equal(member.saveStates.at(-1).revision, 3);
    assert.equal(owner.saveStates.at(-1).request, undefined);

    member.provider.setAwarenessField('cursor', { x: 20, y: 30 });
    await eventually(() => owner.provider.awareness.getStates().get(member.document.clientID)?.cursor?.x === 20, 'presence still syncs');
    await delay(110);
    assert.equal(writes.get(name).length, 2);
});

test('autosave starts a write by the maximum debounce while edits continue', { timeout: 12000 }, async (t) => {
    const name = 'project:602';
    const owner = connect(t, name);
    await eventually(() => owner.provider.synced, 'the client syncs');
    const savedNode = node();
    owner.canvas.addNode(savedNode);

    for (let index = 0; index < 14; index += 1) {
        owner.canvas.setNodeLabel(savedNode.id, `Edit ${index}`);
        await delay(25);
    }

    assert.ok(writes.get(name)?.length >= 1, 'continuous edits do not postpone the first write indefinitely');
    await eventually(() => owner.saveStates.at(-1)?.state === 'saved' && owner.saveStates.at(-1)?.revision === 15, 'the final edit is eventually saved');
});

test('a failed write keeps its document alive for retry after the last client leaves', { timeout: 12000 }, async (t) => {
    const name = 'project:603';
    onWrite.set(name, (attempt) => attempt === 1 ? 503 : 204);
    t.after(() => onWrite.delete(name));
    const owner = connect(t, name);
    await eventually(() => owner.provider.synced, 'the client syncs');
    const savedNode = node();
    owner.canvas.addNode(savedNode);
    await eventually(() => owner.saveStates.some(({ state }) => state === 'failed'), 'the storage error reaches the client');
    assert.equal(snapshots.has(name), false);

    owner.canvas.setNodeLabel(savedNode.id, 'Edit during backoff');
    await eventually(() => !owner.provider.hasUnsyncedChanges, 'the server receives the edit during backoff');
    owner.close();
    await eventually(() => snapshots.has(name) && !server.hocuspocus.documents.has(name), 'the retry flushes before eviction');
    assert.equal(writes.get(name).length, 2);

    const newcomer = connect(t, name);
    await eventually(() => newcomer.provider.synced && newcomer.saveStates.at(-1)?.state === 'saved', 'a fresh client receives the restored status');
    assert.equal(newcomer.canvas.snapshot().nodes[0].data.label, 'Edit during backoff');
});

test('shutdown flushes starter graph edits and a restart restores deletions for fresh and reconnecting clients', { timeout: 15000 }, async (t) => {
    const name = 'project:604';
    const active = makeCollaboration({ debounce: 2000 });
    await active.listen();
    t.after(() => active.destroy());
    const port = active.address.port;
    const roomUrl = `ws://127.0.0.1:${port}`;
    const owner = connect(t, name, { url: roomUrl });
    const member = connect(t, name, { url: roomUrl, token: credential(name, { memberId: '2' }) });
    await eventually(() => owner.provider.synced && member.provider.synced, 'both clients sync');

    const template = materializeTemplateGraph(CANVAS_TEMPLATES[0]);
    assert.ok(owner.canvas.initializeGraph(template));
    await eventually(() => member.canvas.snapshot().edges.length === template.edges.length, 'the collaborator has the initial template');
    const { websocketProvider } = member.provider.configuration;
    websocketProvider.disconnect();
    await eventually(() => !member.provider.synced, 'the collaborator retains an offline copy');

    const removed = template.nodes[0];
    const kept = template.nodes.at(-1);
    owner.canvas.remove(new Set([removed.id]), new Set());
    owner.canvas.setNodeLabel(kept.id, 'Survives restart');
    owner.canvas.setNodeColor(kept.id, 'teal');
    const expected = owner.canvas.snapshot();
    await eventually(() => !owner.provider.hasUnsyncedChanges, 'the service merges all edits');
    assert.equal(writes.has(name), false);
    await active.destroy();
    owner.close();
    assert.equal(writes.get(name)?.length, 1);

    const restarted = makeCollaboration({ port });
    await restarted.listen();
    t.after(() => restarted.destroy());
    const fresh = connect(t, name, { url: roomUrl });
    const isolated = connect(t, 'project:605', { url: roomUrl });
    await eventually(() => fresh.provider.synced && isolated.provider.synced, 'fresh clients sync after restart');
    assert.deepEqual(fresh.canvas.snapshot(), expected);
    assert.deepEqual(isolated.canvas.snapshot(), { nodes: [], edges: [] });
    await websocketProvider.connect();
    await eventually(() => member.provider.synced && !member.provider.hasUnsyncedChanges, 'the offline client merges its history');
    assert.deepEqual(member.canvas.snapshot(), expected);
    assert.deepEqual(fresh.canvas.snapshot(), expected);

    fresh.canvas.remove(new Set(expected.nodes.map(({ id }) => id)), new Set());
    await eventually(() => writes.get(name)?.length === 2 && fresh.saveStates.at(-1)?.state === 'saved', 'deleting the last graph content is durably saved');
    fresh.close();
    member.close();
    await eventually(() => !restarted.hocuspocus.documents.has(name), 'the empty room unloads');
    const empty = connect(t, name, { url: roomUrl });
    await eventually(() => empty.provider.synced, 'the saved empty graph loads');
    assert.deepEqual(empty.canvas.snapshot(), { nodes: [], edges: [] });
    empty.close();
    isolated.close();
});

test('an invalid restore is retryable and cannot overwrite the stored snapshot', { timeout: 12000 }, async (t) => {
    const name = 'project:606';
    const invalid = { version: 1, update: '////' };
    snapshots.set(name, invalid);
    let reason;
    const failed = connect(t, name, { onAuthenticationFailed: (failure) => { reason = failure.reason; } });
    await eventually(() => reason, 'the client receives the restore error');
    assert.equal(reason, 'canvas-restore-failed');
    assert.equal(failed.provider.synced, false);
    assert.equal(server.hocuspocus.documents.has(name), false);
    failed.close();
    assert.deepEqual(snapshots.get(name), invalid);
    assert.equal(writes.has(name), false);

    snapshots.set(name, { version: 1, update: 'AAA=' });
    const retried = connect(t, name);
    await eventually(() => retried.provider.synced, 'a retry loads the repaired object');
    assert.deepEqual(retried.canvas.snapshot(), { nodes: [], edges: [] });
    assert.equal(writes.has(name), false);
});

test('the WebSocket denies expired, wrong-room, and incorrectly signed credentials', { timeout: 10000 }, async (t) => {
    const room = 'project:123';
    const tokens = [
        credential(room, { expires: Math.floor(Date.now() / 1000) - 1 }),
        credential('project:124'),
        credential(room, { key: 'incorrect-key' }),
        '',
    ];
    for (const token of tokens) {
        let denied = false;
        const connection = connect(t, room, { token, onAuthenticationFailed: () => { denied = true; } });
        await eventually(() => denied, 'the invalid credential must be rejected');
        assert.equal(connection.provider.synced, false);
        connection.close();
    }
});

test('authorized clients converge on independent graph edits and keep presence scoped to their room', { timeout: 12000 }, async (t) => {
    const first = connect(t, 'project:201');
    const second = connect(t, 'project:201', { token: credential('project:201', { memberId: '2' }) });
    const otherRoom = connect(t, 'project:202');
    await eventually(() => [first, second, otherRoom].every(({ provider }) => provider.synced), 'all clients sync');

    const firstNode = node();
    const secondNode = node();
    first.canvas.addNode(firstNode);
    second.canvas.addNode(secondNode);
    await eventually(() => first.canvas.snapshot().nodes.length === 2 && second.canvas.snapshot().nodes.length === 2, 'both concurrent inserts appear');

    const edge = { id: randomUUID(), source: firstNode.id, target: secondNode.id, sourceHandle: 'right', targetHandle: 'bottom', data: {} };
    first.canvas.addEdge(edge);
    first.canvas.setNodeLabel(firstNode.id, 'API');
    second.canvas.setNodeColor(firstNode.id, 'teal');
    second.canvas.resizeNode(firstNode.id, { x: -15, y: -20 }, 160, 100);
    await eventually(() => second.canvas.snapshot().edges.length === 1, 'the edge arrives');
    second.canvas.setEdgeLabel(edge.id, 'HTTP');
    await eventually(() => first.canvas.snapshot().edges[0]?.data.label === 'HTTP', 'the label arrives');

    for (const { canvas } of [first, second]) {
        assert.deepEqual(canvas.snapshot().nodes.find(({ id }) => id === firstNode.id), {
            ...firstNode, position: { x: -15, y: -20 }, width: 160, height: 100,
            data: { ...firstNode.data, label: 'API', color: 'teal' },
        });
        assert.deepEqual(canvas.snapshot().edges, [{ ...edge, data: { label: 'HTTP' } }]);
    }
    assert.deepEqual(otherRoom.canvas.snapshot(), { nodes: [], edges: [] });

    const cursor = { x: 87, y: -12 };
    first.provider.setAwarenessField('member', { name: 'First member', hue: 49 });
    first.provider.setAwarenessField('cursor', cursor);
    const firstClientId = first.document.clientID;
    await eventually(() => second.provider.awareness.getStates().get(firstClientId)?.cursor?.x === cursor.x, 'presence is received');
    assert.deepEqual(second.provider.awareness.getStates().get(firstClientId).cursor, cursor);
    assert.equal(otherRoom.provider.awareness.getStates().has(firstClientId), false);
    first.provider.setAwarenessField('cursor', null);
    await eventually(() => second.provider.awareness.getStates().get(firstClientId)?.cursor === null, 'leaving the canvas clears the cursor');

    const projections = [];
    const unsubscribe = second.canvas.subscribe((graph) => projections.push(graph));
    first.canvas.remove(new Set([firstNode.id]), new Set());
    await eventually(() => second.canvas.snapshot().nodes.length === 1, 'node removal arrives');
    unsubscribe();
    assert.equal(projections.length, 1);
    assert.deepEqual(projections[0], { nodes: [secondNode], edges: [] });
    second.canvas.setNodeLabel(firstNode.id, 'Stale draft');
    second.canvas.setEdgeLabel(edge.id, 'Stale draft');
    assert.deepEqual(second.canvas.snapshot(), { nodes: [secondNode], edges: [] });

    first.close();
    await eventually(() => !second.provider.awareness.getStates().has(firstClientId), 'leaving the room clears awareness');
});

test('reconnect gets a fresh credential and reloads the room after its last client leaves', { timeout: 12000 }, async (t) => {
    const room = 'project:301';
    const owner = connect(t, room);
    let credentials = 0;
    const member = connect(t, room, { token: () => {
        credentials += 1;
        return credential(room, { memberId: '2' });
    } });
    await eventually(() => owner.provider.synced && member.provider.synced, 'both members sync');
    const savedNode = node();
    owner.canvas.addNode(savedNode);
    await eventually(() => member.canvas.snapshot().nodes.length === 1, 'member sees the initial node');

    member.provider.configuration.websocketProvider.disconnect();
    await eventually(() => !member.provider.synced, 'member disconnects');
    owner.canvas.setNodeLabel(savedNode.id, 'Kept across reconnect');
    await member.provider.configuration.websocketProvider.connect();
    await eventually(() => member.provider.synced && member.canvas.snapshot().nodes[0]?.data.label === 'Kept across reconnect', 'reconnect receives current graph');
    assert.equal(credentials, 2);

    owner.close();
    member.close();
    await eventually(() => !server.hocuspocus.documents.has(room), 'idle room unloads');
    const newcomer = connect(t, room);
    await eventually(() => newcomer.provider.synced && newcomer.canvas.snapshot().nodes.length === 1, 'the empty client receives the previously saved graph');
    assert.equal(newcomer.canvas.snapshot().nodes[0].data.label, 'Kept across reconnect');
});

test('each starter template creates fresh graph IDs and preserves its node and edge data', () => {
    for (const template of CANVAS_TEMPLATES) {
        const first = materializeTemplateGraph(template);
        const second = materializeTemplateGraph(template);
        const localIds = new Set([...template.graph.nodes, ...template.graph.edges].map(({ id }) => id));
        const importedIds = [...first.nodes, ...first.edges, ...second.nodes, ...second.edges].map(({ id }) => id);

        assert.equal(new Set(importedIds).size, importedIds.length);
        assert.ok(importedIds.every((id) => !localIds.has(id)));
        for (const [index, node] of template.graph.nodes.entries()) {
            assert.deepEqual(first.nodes[index], { ...node, id: first.nodes[index].id });
            assert.notEqual(first.nodes[index].position, node.position);
            assert.notEqual(first.nodes[index].data, node.data);
        }
        for (const [index, edge] of template.graph.edges.entries()) {
            const source = template.graph.nodes.findIndex(({ id }) => id === edge.source);
            const target = template.graph.nodes.findIndex(({ id }) => id === edge.target);
            assert.deepEqual(first.edges[index], { ...edge, id: first.edges[index].id, source: first.nodes[source].id, target: first.nodes[target].id });
            assert.notEqual(first.edges[index].data, edge.data);
        }
    }
});

test('a starter template initializes an empty room once and preserves later edits', { timeout: 12000 }, async (t) => {
    const owner = connect(t, 'project:401');
    const member = connect(t, 'project:401', { token: credential('project:401', { memberId: '2' }) });
    const otherRoom = connect(t, 'project:402');
    await eventually(() => [owner, member, otherRoom].every(({ provider }) => provider.synced), 'all clients sync');

    const template = CANVAS_TEMPLATES.find(({ id }) => id === 'microservices');
    const initial = materializeTemplateGraph(template);
    const ownerUpdates = [];
    const memberUpdates = [];
    const unsubscribeOwner = owner.canvas.subscribe((graph) => ownerUpdates.push(graph));
    const unsubscribeMember = member.canvas.subscribe((graph) => memberUpdates.push(graph));

    assert.equal(owner.canvas.initializeGraph(initial), true);
    await eventually(() => member.canvas.snapshot().edges.some(({ id }) => id === initial.edges[0].id), 'member receives the starter graph');
    unsubscribeOwner();
    unsubscribeMember();
    assert.deepEqual(ownerUpdates, [initial]);
    assert.deepEqual(memberUpdates, [initial]);
    assert.deepEqual(otherRoom.canvas.snapshot(), { nodes: [], edges: [] });

    member.canvas.setNodeLabel(initial.nodes[0].id, 'Edited client');
    member.canvas.setEdgeLabel(initial.edges[0].id, 'Edited connection');
    await eventually(() => owner.canvas.snapshot().nodes[0].data.label === 'Edited client'
        && owner.canvas.snapshot().edges[0].data.label === 'Edited connection', 'imported nodes and edges can be edited collaboratively');

    const editedGraph = owner.canvas.snapshot();
    const otherGraph = materializeTemplateGraph(template);
    assert.equal(owner.canvas.initializeGraph(otherGraph), false);
    assert.deepEqual(owner.canvas.snapshot(), editedGraph);
    assert.equal(otherRoom.canvas.initializeGraph(otherGraph), true);
    assert.deepEqual(otherRoom.canvas.snapshot(), otherGraph);
});

test('canvas history groups the label session, keeps separate gestures, and resets redo after a new edit', (t) => {
    const document = new Doc();
    t.after(() => document.destroy());
    const canvas = new CanvasDocument(document);
    const starter = node();
    let history;
    t.after(canvas.subscribeHistory((state) => { history = state; }));

    canvas.initializeGraph({ nodes: [starter], edges: [] });
    assert.deepEqual(history, { canUndo: false, canRedo: false });
    canvas.setNodeLabel(starter.id, 'A');
    canvas.setNodeLabel(starter.id, 'API');
    canvas.finishNodeLabelEdit();
    canvas.setNodeLabel(starter.id, 'Gateway');
    canvas.finishNodeLabelEdit();
    const position = { x: 85, y: 120 };
    canvas.moveNodes(new Map([[starter.id, position]]));
    canvas.resizeNode(starter.id, position, 220, 100);

    canvas.undo();
    assert.deepEqual(canvas.snapshot().nodes[0], { ...starter, position, data: { ...starter.data, label: 'Gateway' } });
    canvas.undo();
    assert.deepEqual(canvas.snapshot().nodes[0].position, starter.position);
    canvas.undo();
    assert.equal(canvas.snapshot().nodes[0].data.label, 'API');
    canvas.undo();
    assert.deepEqual(canvas.snapshot().nodes, [starter]);
    assert.deepEqual(history, { canUndo: false, canRedo: true });

    canvas.redo();
    assert.equal(canvas.snapshot().nodes[0].data.label, 'API');
    canvas.moveNodes(new Map([[starter.id, { ...starter.position }]]));
    assert.deepEqual(history, { canUndo: true, canRedo: true });
    canvas.setNodeColor(starter.id, 'teal');
    assert.deepEqual(history, { canUndo: true, canRedo: false });
});

test('undo and redo sync as graph updates and retain collaborators’ edits', { timeout: 12000 }, async (t) => {
    const owner = connect(t, 'project:501');
    const member = connect(t, 'project:501', { token: credential('project:501', { memberId: '2' }) });
    await eventually(() => owner.provider.synced && member.provider.synced, 'both clients sync');

    const source = node();
    const target = node();
    const edge = { id: randomUUID(), source: source.id, target: target.id, data: { label: 'HTTP' } };
    member.canvas.initializeGraph({ nodes: [source, target], edges: [edge] });
    await eventually(() => owner.canvas.snapshot().edges.length === 1, 'owner sees the initial graph');
    let history;
    t.after(owner.canvas.subscribeHistory((state) => { history = state; }));
    assert.deepEqual(history, { canUndo: false, canRedo: false });

    owner.canvas.setEdgeLabel(edge.id, 'HTTPS');
    await eventually(() => member.canvas.snapshot().edges[0]?.data.label === 'HTTPS', 'member sees the label edit');
    member.canvas.setNodeColor(target.id, 'teal');
    member.canvas.setEdgeLabel(edge.id, 'gRPC');
    await eventually(() => owner.canvas.snapshot().edges[0]?.data.label === 'gRPC', 'owner sees the later member edits');
    owner.canvas.undo();
    assert.equal(owner.canvas.snapshot().edges[0].data.label, 'gRPC');
    assert.deepEqual(history, { canUndo: false, canRedo: false });

    owner.canvas.remove(new Set([source.id]), new Set());
    await eventually(() => member.canvas.snapshot().edges.length === 0, 'deleting a node also removes its edge');
    owner.canvas.undo();
    await eventually(() => member.canvas.snapshot().edges[0]?.data.label === 'gRPC', 'undo restores the node and edge together');
    assert.deepEqual(member.canvas.snapshot().nodes.find(({ id }) => id === target.id)?.data, { ...target.data, color: 'teal' });

    owner.canvas.redo();
    await eventually(() => member.canvas.snapshot().edges.length === 0, 'redo removes the node and edge again');
    assert.deepEqual(member.canvas.snapshot().nodes, [{ ...target, data: { ...target.data, color: 'teal' } }]);
    assert.deepEqual(history, { canUndo: true, canRedo: false });
});
