import { useCallback, useEffect, useRef, useState } from 'react';
import { projectRequest } from '@/lib/project-request';
import type { ProjectAiSignal } from './use-project-ai';

export interface ProjectSpecUrls {
    specRunsUrl: string;
    currentSpecRunUrl: string;
    specsUrl: string;
}

export type SpecCanvasAvailability = 'connecting' | 'unavailable' | 'saving' | 'failed' | 'empty' | 'ready';

const phaseLabels = {
    queued: 'Spec queued',
    reading: 'Reading the saved canvas…',
    generating: 'Generating Markdown…',
    saving: 'Saving the spec…',
    completed: 'Spec ready',
    failed: 'Spec generation failed',
};

interface SpecRun {
    id: string;
    status: 'queued' | 'running' | 'completed' | 'failed';
    phase: keyof typeof phaseLabels;
    failureReason: string | null;
    specId: string | null;
}

export interface ProjectSpec {
    id: string;
    filename: string;
    createdAt: string;
    previewUrl: string;
    downloadUrl: string;
}

interface SpecPage {
    specs: ProjectSpec[];
    nextCursor: string | null;
}

interface SpecRequests {
    signal: AbortSignal;
    refreshRun: () => Promise<void>;
    acceptRun: (run: SpecRun) => void;
    readList: (mode: 'open' | 'refresh' | 'earlier') => Promise<void>;
}

const uncertainSubmission = 'The submission could not be confirmed. Retry to check the same request.';

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
    return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

function isDate(value: unknown): value is string {
    return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function readRun(value: unknown): SpecRun | null {
    if (!isRecord(value)) throw new Error('Invalid spec run response.');
    const run = value.run;
    if (run === null) return null;

    if (!isRecord(run) || typeof run.id !== 'string' || !/^[1-9]\d{0,18}$/.test(run.id)
        || (run.status !== 'queued' && run.status !== 'running' && run.status !== 'completed' && run.status !== 'failed')
        || typeof run.phase !== 'string' || !Object.hasOwn(phaseLabels, run.phase)
        || (run.failureReason !== null && typeof run.failureReason !== 'string')
        || (run.specId !== null && !isUuid(run.specId))
        || (run.status === 'completed') !== (run.specId !== null)
        || !isDate(run.createdAt) || !isDate(run.updatedAt)
        || (run.startedAt !== null && !isDate(run.startedAt))
        || (run.finishedAt !== null && !isDate(run.finishedAt))) {
        throw new Error('Invalid spec run response.');
    }
    return { id: run.id, status: run.status, phase: run.phase as SpecRun['phase'], failureReason: run.failureReason, specId: run.specId };
}

function isSpec(value: unknown, endpoint: URL): value is ProjectSpec {
    if (!isRecord(value) || !isUuid(value.id) || !isDate(value.createdAt)
        || typeof value.filename !== 'string' || !/^[a-z0-9-]+\.md$/.test(value.filename)
        || typeof value.previewUrl !== 'string' || typeof value.downloadUrl !== 'string') return false;

    const path = endpoint.pathname + '/' + value.id;
    return value.previewUrl === path && value.downloadUrl === path + '/download';
}

async function getPage(url: string, signal: AbortSignal, cursor: string | null): Promise<SpecPage> {
    const endpoint = new URL(url, window.location.origin);
    if (cursor) endpoint.searchParams.set('cursor', cursor);
    const response = await projectRequest(endpoint.href, { signal });
    if (!response.ok) throw new Error('Could not load specs.');

    const page: unknown = await response.json();
    if (!isRecord(page) || !Array.isArray(page.specs) || !page.specs.every((spec) => isSpec(spec, endpoint))
        || (page.nextCursor !== null && !isUuid(page.nextCursor))) {
        throw new Error('Invalid spec list response.');
    }
    return { specs: page.specs, nextCursor: page.nextCursor };
}

function updateList(current: SpecPage | null, incoming: SpecPage, earlier: boolean): SpecPage {
    if (!current) return incoming;
    if (earlier) return { specs: [...current.specs, ...incoming.specs], nextCursor: incoming.nextCursor };

    const lastIncoming = incoming.specs.at(-1);
    if (!lastIncoming || !incoming.nextCursor) return incoming;

    const overlap = current.specs.findIndex((spec) => spec.id === lastIncoming.id);
    return overlap >= 0
        ? { specs: [...incoming.specs, ...current.specs.slice(overlap + 1)], nextCursor: current.nextCursor }
        : incoming;
}

export async function readSpecPreview(url: string, signal: AbortSignal): Promise<string> {
    const endpoint = new URL(url, window.location.origin);
    endpoint.searchParams.set('render', '1');
    const response = await projectRequest(endpoint.href, { signal });
    if (!response.ok) throw new Error('Could not load the spec.');

    const preview: unknown = await response.json();
    if (!isRecord(preview) || typeof preview.markdown !== 'string' || typeof preview.html !== 'string') {
        throw new Error('Invalid spec preview response.');
    }

    return preview.html;
}

export function useProjectSpecs({ specRunsUrl, currentSpecRunUrl, specsUrl }: ProjectSpecUrls) {
    const [run, setRun] = useState<SpecRun | null>(null);
    const [runLoaded, setRunLoaded] = useState(false);
    const [runError, setRunError] = useState(false);
    const [list, setList] = useState<SpecPage | null>(null);
    const [listLoading, setListLoading] = useState(false);
    const [listError, setListError] = useState<'earlier' | 'refresh' | null>(null);
    const [pending, setPending] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [uncertain, setUncertain] = useState(false);
    const requests = useRef<SpecRequests | null>(null);
    const requestId = useRef<string | null>(null);
    const submitting = useRef(false);
    const active = run?.status === 'queued' || run?.status === 'running';

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        let runVersion = 0;
        let readingRun = false;
        let refreshRunAgain = false;
        let latestListRequest = 0;
        let currentList: SpecPage | null = null;
        let listWasOpened = false;
        let publishedSpecId: string | null = null;

        async function refreshRun() {
            if (readingRun) {
                refreshRunAgain = true;
                return;
            }

            readingRun = true;
            const version = runVersion;
            try {
                const response = await projectRequest(currentSpecRunUrl, { signal });
                if (!response.ok) throw new Error('Could not load the current spec run.');
                const current = readRun(await response.json());
                if (signal.aborted || version !== runVersion) return;

                setRun(current);
                setRunLoaded(true);
                setRunError(false);
                if (current?.specId && current.specId !== publishedSpecId) {
                    publishedSpecId = current.specId;
                    void readList('refresh');
                }
            } catch {
                if (!signal.aborted && version === runVersion) setRunError(true);
            } finally {
                readingRun = false;
                if (refreshRunAgain && !signal.aborted) {
                    refreshRunAgain = false;
                    void refreshRun();
                }
            }
        }

        async function readList(mode: 'open' | 'refresh' | 'earlier') {
            if (mode === 'open') listWasOpened = true;
            const earlier = mode === 'earlier';
            const cursor = earlier ? currentList?.nextCursor : null;
            if (!listWasOpened || (earlier && !cursor)) return;

            const sequence = ++latestListRequest;
            setListLoading(true);
            setListError(null);
            try {
                const page = await getPage(specsUrl, signal, cursor ?? null);
                if (signal.aborted || sequence !== latestListRequest) return;
                currentList = updateList(currentList, page, earlier);
                setList(currentList);
            } catch {
                if (!signal.aborted && sequence === latestListRequest) setListError(earlier ? 'earlier' : 'refresh');
            } finally {
                if (!signal.aborted && sequence === latestListRequest) setListLoading(false);
            }
        }

        function acceptRun(accepted: SpecRun) {
            runVersion += 1;
            setRun((current) => !current || current.id.length < accepted.id.length
                || (current.id.length === accepted.id.length && current.id < accepted.id) ? accepted : current);
        }

        requests.current = { signal, refreshRun, acceptRun, readList };
        void refreshRun();
        return () => {
            controller.abort();
            requests.current = null;
        };
    }, [currentSpecRunUrl, specsUrl]);

    const refreshRun = useCallback(() => void requests.current?.refreshRun(), []);
    const openList = useCallback(() => void requests.current?.readList('open'), []);
    const receiveRoomSignal = useCallback((signal: ProjectAiSignal) => {
        if (signal === 'room-synced' || signal === 'spec-run-changed') refreshRun();
        if (signal === 'room-synced' || signal === 'specs-changed') void requests.current?.readList('refresh');
    }, [refreshRun]);

    useEffect(() => {
        const timer = window.setInterval(refreshRun, active ? 4000 : 15000);
        window.addEventListener('focus', refreshRun);
        return () => {
            window.clearInterval(timer);
            window.removeEventListener('focus', refreshRun);
        };
    }, [active, refreshRun]);

    async function submit() {
        const state = requests.current;
        if (!state || submitting.current || active || !runLoaded || runError) return;

        requestId.current ??= crypto.randomUUID();
        submitting.current = true;
        setPending(true);
        setSubmitError(null);

        try {
            const response = await projectRequest(specRunsUrl, {
                method: 'POST',
                signal: state.signal,
                body: JSON.stringify({ requestId: requestId.current }),
            });
            if (state.signal.aborted) return;
            if (response.ok) {
                const accepted = readRun(await response.json());
                if (!accepted) throw new Error(uncertainSubmission);
                if (state.signal.aborted) return;
                if (response.status === 202) state.acceptRun(accepted);
                requestId.current = null;
                setUncertain(false);
            } else {
                const failures: Record<number, string> = {
                    401: 'Sign in again to generate a spec.',
                    403: 'You no longer have access to this project.',
                    404: 'This project is no longer available.',
                    409: 'A spec run is already active for this project.',
                    419: 'Your session expired. Reload the project and try again.',
                    422: 'The request was invalid. Try generating again.',
                    429: 'Too many requests. Try again shortly.',
                };
                if (!failures[response.status]) throw new Error(uncertainSubmission);
                requestId.current = null;
                setUncertain(false);
                setSubmitError(failures[response.status]);
            }
        } catch {
            if (state.signal.aborted) return;
            setUncertain(true);
            setSubmitError(uncertainSubmission);
        } finally {
            if (!state.signal.aborted) {
                submitting.current = false;
                setPending(false);
                void state.refreshRun();
            }
        }
    }

    return {
        run, active, runLoaded, runError, phaseLabel: run && phaseLabels[run.phase], refreshRun,
        list, listLoading, listError, openList,
        loadEarlier: () => void requests.current?.readList('earlier'),
        retryList: () => void requests.current?.readList(listError ?? 'refresh'),
        pending, submitError, uncertain, submit, receiveRoomSignal,
    };
}
