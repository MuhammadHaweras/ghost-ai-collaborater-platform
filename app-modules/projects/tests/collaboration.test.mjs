import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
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
const server = createCollaborationServer({ secret, port: 0, quiet: true });
let url;

before(async () => {
    await server.listen();
    url = `ws://127.0.0.1:${server.address.port}`;
});

after(async () => {
    await server.destroy();
});

function credential(document, { expires = Math.floor(Date.now() / 1000) + 120, memberId = '1', key = secret } = {}) {
    const payload = Buffer.from(JSON.stringify({ sub: memberId, doc: document, exp: expires })).toString('base64url');
    const signature = createHmac('sha256', key).update(payload).digest('base64url');
    return `${payload}.${signature}`;
}

function connect(testContext, name, options = {}) {
    const document = new Doc();
    const canvas = new CanvasDocument(document);
    const provider = new HocuspocusProvider({ url, name, document, token: credential(name), ...options });
    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        provider.destroy();
        document.destroy();
    };
    testContext.after(close);
    return { provider, document, canvas, close };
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
