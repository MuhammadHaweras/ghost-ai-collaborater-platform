import { useCallback, useEffect, useRef, useState } from 'react';
import { projectRequest } from '@/lib/project-request';
import { createRunRefresh } from './run-refresh';

export type ProjectAiSignal = 'design-run-changed' | 'chat-messages-changed' | 'spec-run-changed' | 'specs-changed' | 'room-synced';
type RunStatus = 'queued' | 'running' | 'completed' | 'failed';
type RunPhase = 'queued' | 'reading' | 'generating' | 'applying' | 'saving' | 'completed' | 'failed';

interface DesignRun {
    id: string;
    status: RunStatus;
    phase: RunPhase;
    failureReason: string | null;
}

export interface ProjectChatMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    authorName: string;
    createdAt: string;
    runId: string | null;
}

export interface ProjectAiUrls {
    designRunsUrl: string;
    currentDesignRunUrl: string;
    chatMessagesUrl: string;
}

interface ChatPage {
    messages: ProjectChatMessage[];
    previousCursor: string | null;
    latestCursor: string | null;
    hasMoreNewer: boolean;
}

interface WorkspaceRequests {
    abort: AbortController;
    runRequest: number;
    refreshRun: ReturnType<typeof createRunRefresh>;
    refreshChat: () => Promise<void>;
}

const statuses: readonly unknown[] = ['queued', 'running', 'completed', 'failed'];
const phases: Readonly<Record<RunPhase, string>> = {
    queued: 'Design queued',
    reading: 'Reading the canvas…',
    generating: 'Designing…',
    applying: 'Applying changes…',
    saving: 'Saving the design…',
    completed: 'Design complete',
    failed: 'Design failed',
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
    return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value);
}

function isIdOrNull(value: unknown): value is string | null {
    return value === null || isId(value);
}

function readRun(value: unknown): DesignRun | null {
    if (!isRecord(value)) throw new Error('Invalid run response.');
    const run = value.run;
    if (run === null) return null;
    if (!isRecord(run) || !isId(run.id) || !statuses.includes(run.status)
        || typeof run.phase !== 'string' || !Object.hasOwn(phases, run.phase)
        || !(run.failureReason === null || typeof run.failureReason === 'string')) {
        throw new Error('Invalid run response.');
    }
    return { id: run.id, status: run.status as RunStatus, phase: run.phase as RunPhase, failureReason: run.failureReason };
}

function isChatMessage(value: unknown): value is ProjectChatMessage {
    return isRecord(value) && isId(value.id) && isIdOrNull(value.runId)
        && (value.role === 'user' || value.role === 'assistant') && typeof value.content === 'string'
        && typeof value.authorName === 'string' && typeof value.createdAt === 'string'
        && Number.isFinite(Date.parse(value.createdAt));
}

async function getPage(url: string, signal: AbortSignal, cursor?: { before: string } | { after: string }): Promise<ChatPage> {
    const endpoint = new URL(url, window.location.origin);
    if (cursor) endpoint.search = new URLSearchParams(cursor).toString();
    const response = await projectRequest(endpoint.href, { signal });
    if (!response.ok) throw new Error('Could not load the chat.');
    const page: unknown = await response.json();
    if (!isRecord(page) || !Array.isArray(page.messages) || !page.messages.every(isChatMessage)
        || !isIdOrNull(page.previousCursor) || !isIdOrNull(page.latestCursor) || typeof page.hasMoreNewer !== 'boolean'
        || (page.hasMoreNewer && page.latestCursor === null)) {
        throw new Error('Invalid chat response.');
    }
    return { messages: page.messages, previousCursor: page.previousCursor, latestCursor: page.latestCursor, hasMoreNewer: page.hasMoreNewer };
}

function mergeMessages(current: ProjectChatMessage[], incoming: ProjectChatMessage[]) {
    const messages = new Map(current.map((message) => [message.id, message]));
    for (const message of incoming) messages.set(message.id, message);
    return [...messages.values()].sort((a, b) => a.id.length - b.id.length || a.id.localeCompare(b.id));
}

async function rejectionMessage(response: Response): Promise<string> {
    if ([401, 403, 404].includes(response.status)) return 'You no longer have access to this project.';
    if (response.status === 419) return 'Your session expired. Reload the project to send your draft.';
    if (response.status === 429) return 'Too many requests. Try again shortly.';
    if (response.status === 409 || response.status === 422) {
        const body: unknown = await response.json().catch(() => null);
        if (isRecord(body) && isRecord(body.errors) && Array.isArray(body.errors.prompt) && typeof body.errors.prompt[0] === 'string') {
            return body.errors.prompt[0];
        }
        if (isRecord(body) && typeof body.message === 'string') return body.message;
    }
    return 'Could not confirm your submission. Try sending the same draft again.';
}

export function useProjectAi({ designRunsUrl, currentDesignRunUrl, chatMessagesUrl }: ProjectAiUrls, isPanelOpen: boolean) {
    const [run, setRun] = useState<DesignRun | null>(null);
    const [runError, setRunError] = useState(false);
    const [messages, setMessages] = useState<ProjectChatMessage[]>([]);
    const [chatLoaded, setChatLoaded] = useState(false);
    const [chatError, setChatError] = useState(false);
    const [previousCursor, setPreviousCursor] = useState<string | null>(null);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const requests = useRef<WorkspaceRequests | null>(null);
    const active = run?.status === 'queued' || run?.status === 'running';
    const completedRunId = run?.status === 'completed' ? run.id : null;

    useEffect(() => {
        const abort = new AbortController();
        const refreshRun = createRunRefresh(abort.signal, readCurrentRun);
        const state: WorkspaceRequests = { abort, runRequest: 0, refreshRun, refreshChat };
        requests.current = state;
        let latest: string | null = null;
        let chatInFlight = false;
        let refreshChatAgain = false;

        async function readCurrentRun() {
            const request = ++state.runRequest;
            try {
                const response = await projectRequest(currentDesignRunUrl, { signal: abort.signal });
                if (!response.ok) throw new Error('Could not load the current run.');
                const current = readRun(await response.json());
                if (!abort.signal.aborted && request === state.runRequest) {
                    setRun(current);
                    setRunError(false);
                }
            } catch {
                if (!abort.signal.aborted && request === state.runRequest) setRunError(true);
            }
        }

        async function refreshChat() {
            if (chatInFlight) {
                refreshChatAgain = true;
                return;
            }
            chatInFlight = true;
            try {
                do {
                    refreshChatAgain = false;
                    const isInitial = latest === null;
                    const page = await getPage(chatMessagesUrl, abort.signal, latest ? { after: latest } : undefined);
                    if (abort.signal.aborted) return;
                    latest = page.latestCursor ?? latest;
                    if (isInitial) setPreviousCursor(page.previousCursor);
                    setMessages((existing) => mergeMessages(existing, page.messages));
                    setChatLoaded(true);
                    setChatError(false);
                    refreshChatAgain ||= page.hasMoreNewer;
                } while (refreshChatAgain && !abort.signal.aborted);
            } catch {
                if (!abort.signal.aborted) setChatError(true);
            } finally {
                chatInFlight = false;
            }
        }

        void refreshRun();
        return () => {
            abort.abort();
            requests.current = null;
        };
    }, [chatMessagesUrl, currentDesignRunUrl]);

    useEffect(() => {
        if (isPanelOpen) void requests.current?.refreshChat();
    }, [isPanelOpen, completedRunId]);

    useEffect(() => {
        function refresh() {
            void requests.current?.refreshRun();
            if (isPanelOpen) void requests.current?.refreshChat();
        }
        window.addEventListener('focus', refresh);
        return () => window.removeEventListener('focus', refresh);
    }, [isPanelOpen]);

    useEffect(() => {
        if (!active) return;
        const timer = window.setInterval(() => void requests.current?.refreshRun('poll'), 4000);
        return () => window.clearInterval(timer);
    }, [active]);

    const receiveRoomSignal = useCallback((signal: ProjectAiSignal) => {
        if (signal === 'room-synced' || signal === 'design-run-changed') void requests.current?.refreshRun();
        if (signal === 'room-synced' || signal === 'chat-messages-changed') void requests.current?.refreshChat();
    }, []);

    async function submit(prompt: string, requestId: string): Promise<string | null> {
        const state = requests.current;
        if (!state) return 'The workspace is still loading. Try again shortly.';
        try {
            const response = await projectRequest(designRunsUrl, {
                method: 'POST',
                signal: state.abort.signal,
                body: JSON.stringify({ prompt, requestId }),
            });
            if (!response.ok) {
                if (response.status === 409) void state.refreshRun();
                return await rejectionMessage(response);
            }
            const accepted = readRun(await response.json());
            if (!accepted) throw new Error('The submission could not be confirmed.');
            if (!state.abort.signal.aborted) {
                // A replay can return an older run. Let the current endpoint resolve it.
                if (response.status === 202) {
                    ++state.runRequest;
                    setRun(accepted);
                    setRunError(false);
                }
                void state.refreshRun();
                void state.refreshChat();
            }
            return null;
        } catch {
            void state.refreshRun();
            void state.refreshChat();
            return 'Could not confirm your submission. Try sending the same draft again.';
        }
    }

    async function loadOlder() {
        const state = requests.current;
        if (!state || !previousCursor || loadingOlder) return;
        setLoadingOlder(true);
        try {
            const page = await getPage(chatMessagesUrl, state.abort.signal, { before: previousCursor });
            if (state.abort.signal.aborted) return;
            setMessages((existing) => mergeMessages(existing, page.messages));
            setPreviousCursor(page.previousCursor);
            setChatError(false);
        } catch {
            if (!state.abort.signal.aborted) setChatError(true);
        } finally {
            if (!state.abort.signal.aborted) setLoadingOlder(false);
        }
    }

    return {
        active, run, runError, phaseText: run ? phases[run.phase] : null,
        messages, chatLoaded, chatError, previousCursor, loadingOlder,
        submit, loadOlder, receiveRoomSignal,
        refreshChat: () => void requests.current?.refreshChat(),
    };
}
