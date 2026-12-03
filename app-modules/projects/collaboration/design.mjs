import { timingSafeEqual } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { applyUpdate, Doc, encodeStateAsUpdate, Map as YMap } from 'yjs';
import { isCanvasPosition, isNodeColor, isNodeHandle, isNodeShape } from '../../../resources/js/types/canvas.ts';

export const DESIGN_MARKERS = 'design-applied-runs';

const eventTypes = new Set(['design-run-changed', 'chat-messages-changed', 'spec-run-changed', 'specs-changed']);
const text = (value) => typeof value === 'string' && Array.from(value).length <= 255;
const coordinate = (value) => Number.isFinite(value) && Math.abs(value) <= 50_000;
const dimension = (value) => Number.isFinite(value) && value >= 24 && value <= 2000;
const endpointId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128;
const hasOwn = (object, key) => Object.hasOwn(object, key);
const nodeChecks = { x: coordinate, y: coordinate, width: dimension, height: dimension, label: text, shape: isNodeShape, color: isNodeColor };
const edgeChecks = { source: endpointId, target: endpointId, sourceHandle: isNodeHandle, targetHandle: isNodeHandle, label: text };

class DesignRequestError extends Error {
    constructor(status) {
        super('Invalid project design request.');
        this.status = status;
    }
}

function requireCondition(condition, status = 422) {
    if (!condition) throw new DesignRequestError(status);
}

function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateFields(fields, validators, required) {
    requireCondition(isRecord(fields) && required.every((key) => hasOwn(fields, key)));
    const entries = Object.entries(fields);
    requireCondition(entries.length > 0 && entries.every(([key, value]) => hasOwn(validators, key) && validators[key](value)));
}

function readNode(id, map) {
    if (!(map instanceof YMap)) return null;
    const position = map.get('position');
    const { width, height, label, shape, color } = Object.fromEntries(map.entries());
    if (!isCanvasPosition(position) || !Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0
        || typeof label !== 'string' || !isNodeShape(shape) || !isNodeColor(color)) return null;
    return { id, x: position.x + 0, y: position.y + 0, width, height, label, shape, color };
}

function readEdge(id, map, nodes) {
    if (!(map instanceof YMap)) return null;
    const { source, target, sourceHandle, targetHandle, label } = Object.fromEntries(map.entries());
    if (typeof source !== 'string' || typeof target !== 'string' || !nodes.has(source) || !nodes.has(target)) return null;
    return {
        id, source, target,
        ...(isNodeHandle(sourceHandle) && { sourceHandle }),
        ...(isNodeHandle(targetHandle) && { targetHandle }),
        ...(typeof label === 'string' && { label }),
    };
}

function readGraph(document) {
    const nodes = new Map();
    const edges = new Map();
    for (const [id, map] of document.getMap('nodes')) {
        const node = readNode(id, map);
        if (node) nodes.set(id, node);
    }
    for (const [id, map] of document.getMap('edges')) {
        const edge = readEdge(id, map, nodes);
        if (edge) edges.set(id, edge);
    }
    return { nodes, edges };
}

function setNodeFields(map, fields) {
    const { x, y, ...rest } = fields;
    if (x !== undefined) map.set('position', { x, y });
    for (const [key, value] of Object.entries(rest)) map.set(key, value);
}

function matchesFields(entry, before, keys) {
    return isRecord(before) && keys.length === Object.keys(before).length
        && keys.every((key) => hasOwn(before, key) && isDeepStrictEqual(entry[key], before[key]));
}

function applyPlan(document, runId, operations) {
    requireCondition(Array.isArray(operations) && operations.length <= 60);
    const { nodes, edges } = readGraph(document);
    const nodeMap = document.getMap('nodes');
    const edgeMap = document.getMap('edges');
    const changes = [];

    for (const [index, operation] of operations.entries()) {
        requireCondition(isRecord(operation) && endpointId(operation.id));
        const { type, id, fields, before, incident } = operation;
        if (type === 'add_node' || type === 'add_edge') {
            requireCondition(id === 'ai-' + runId + '-' + (index + 1));
            requireCondition(!nodes.has(id) && !edges.has(id) && !nodeMap.has(id) && !edgeMap.has(id), 409);
        }

        switch (type) {
            case 'add_node':
                validateFields(fields, nodeChecks, Object.keys(nodeChecks));
                nodes.set(id, { id, ...fields });
                changes.push(() => {
                    const map = new YMap();
                    setNodeFields(map, fields);
                    nodeMap.set(id, map);
                });
                break;
            case 'move_node':
            case 'resize_node':
            case 'edit_node': {
                const allowed = type === 'move_node' ? ['x', 'y']
                    : type === 'resize_node' ? ['width', 'height'] : ['label', 'shape', 'color'];
                const validators = Object.fromEntries(allowed.map((key) => [key, nodeChecks[key]]));
                validateFields(fields, validators, type === 'edit_node' ? [] : allowed);
                const node = nodes.get(id);
                requireCondition(node && matchesFields(node, before, Object.keys(fields)), 409);
                nodes.set(id, { ...node, ...fields });
                changes.push(() => setNodeFields(nodeMap.get(id), fields));
                break;
            }
            case 'delete_node': {
                const node = nodes.get(id);
                requireCondition(node && isDeepStrictEqual(node, before), 409);
                const current = [...edges.values()].filter((edge) => edge.source === id || edge.target === id);
                requireCondition(Array.isArray(incident), 422);
                const expected = new Map(incident.map((edge) => [edge?.id, edge]));
                requireCondition(current.length === expected.size && current.every((edge) => isDeepStrictEqual(edge, expected.get(edge.id))), 409);
                nodes.delete(id);
                for (const edge of current) edges.delete(edge.id);
                changes.push(() => {
                    nodeMap.delete(id);
                    for (const [edgeId, edge] of edgeMap) {
                        if (edge instanceof YMap && (edge.get('source') === id || edge.get('target') === id)) edgeMap.delete(edgeId);
                    }
                });
                break;
            }
            case 'add_edge':
                validateFields(fields, edgeChecks, ['source', 'target']);
                requireCondition(nodes.has(fields.source) && nodes.has(fields.target), 409);
                edges.set(id, { id, ...fields });
                changes.push(() => edgeMap.set(id, new YMap(Object.entries(fields))));
                break;
            case 'delete_edge':
                requireCondition(edges.has(id) && isDeepStrictEqual(edges.get(id), before), 409);
                edges.delete(id);
                changes.push(() => edgeMap.delete(id));
                break;
            default:
                throw new DesignRequestError(422);
        }
    }

    for (const change of changes) change();
    document.getMap(DESIGN_MARKERS).set(runId, true);
}

export function validateClientUpdate(document, update) {
    if (update.byteLength === 2 && update[0] === 0 && update[1] === 0) return;

    // Validate the merged update before Hocuspocus can apply or relay it to other clients.
    const candidate = new Doc();
    try {
        applyUpdate(candidate, encodeStateAsUpdate(document));
        let markersChanged = false;
        candidate.getMap(DESIGN_MARKERS).observeDeep(() => { markersChanged = true; });
        applyUpdate(candidate, update);
        if (markersChanged || candidate.store.pendingStructs || candidate.store.pendingDs) {
            throw new Error('Client updates cannot modify design run markers or leave unresolved history.');
        }
    } finally {
        candidate.destroy();
    }
}

async function readBody(request) {
    let bytes = 0;
    const chunks = [];
    // Keep the socket available for the error response after rejecting a large body.
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        bytes += chunk.length;
        requireCondition(bytes <= 2 * 1024 * 1024, 413);
        chunks.push(chunk);
    }
    try {
        const body = JSON.parse(Buffer.concat(chunks));
        requireCondition(isRecord(body));
        return body;
    } catch {
        throw new DesignRequestError(422);
    }
}

function authorized(secret, authorization) {
    if (!secret || typeof authorization !== 'string') return false;
    const supplied = Buffer.from(authorization);
    const expected = Buffer.from('Bearer ' + secret);
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function json(response, status, body) {
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' });
    response.end(JSON.stringify(body));
}

export function designRequestHandler(secret, rooms) {
    if (secret !== undefined && (typeof secret !== 'string' || Buffer.byteLength(secret) < 32)) {
        throw new Error('COLLABORATION_DESIGN_SECRET must be a shared secret of at least 32 bytes.');
    }

    return async ({ instance, request, response }) => {
        const match = /^\/internal\/projects\/([1-9]\d{0,18})\/design\/(graph(\?saved=1)?|events|runs\/([1-9]\d{0,18}))$/.exec(request.url);
        if (!match) return;

        const [, projectId, endpoint, saved, runId] = match;
        const name = 'project:' + projectId;
        try {
            requireCondition(authorized(secret, request.headers.authorization), 401);
            if (endpoint === 'events') {
                requireCondition(request.method === 'POST', 405);
                const { types } = await readBody(request);
                requireCondition(Array.isArray(types) && types.length > 0 && types.length <= eventTypes.size
                    && types.every((type) => eventTypes.has(type)));
                const document = instance.documents.get(name);
                for (const type of new Set(types)) document?.broadcastStateless(JSON.stringify({ type }));
                response.writeHead(204).end();
            } else {
                requireCondition(request.method === 'GET' || (runId && request.method === 'POST'), 405);
                const body = request.method === 'POST' ? await readBody(request) : null;
                const direct = await instance.openDirectConnection(name);
                try {
                    if (endpoint === 'graph' || saved) {
                        const room = rooms.get(direct.document);
                        requireCondition(!saved || room.revision === room.savedRevision, 409);
                        const { nodes, edges } = readGraph(direct.document);
                        json(response, 200, {
                            nodes: [...nodes.values()], edges: [...edges.values()],
                            ...(saved && { revision: room.savedRevision }),
                        });
                    } else {
                        const markers = direct.document.getMap(DESIGN_MARKERS);
                        if (body && !markers.has(runId)) {
                            await direct.transact((document) => applyPlan(document, runId, body.operations));
                        }
                        const state = rooms.get(direct.document).savedRuns.has(runId) ? 'saved'
                            : markers.has(runId) ? 'saving' : 'missing';
                        json(response, 200, { state });
                    }
                } finally {
                    await direct.disconnect({ unloadImmediately: false });
                }
            }
        } catch (error) {
            if (response.headersSent) return Promise.reject();
            const status = error instanceof DesignRequestError ? error.status : 503;
            if (status === 503) console.error('Could not serve an internal design request for ' + name + ': ' + error.message);
            json(response, status, { message: 'The room could not process the design request.' });
        }
        // A handled request must bypass the Hocuspocus default HTTP response.
        return Promise.reject();
    };
}
