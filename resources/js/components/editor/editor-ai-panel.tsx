import { ArrowRight, ArrowUp, Bot, Download, FileText, LoaderCircle, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { ProjectChatMessage, useProjectAi } from './use-project-ai';

interface EditorAiPanelProps {
    id: string;
    isOpen: boolean;
    onClose: () => void;
    ai: ReturnType<typeof useProjectAi>;
}

const starterPrompts = [
    'Design an e-commerce backend',
    'Create a chat app architecture',
    'Build a CI/CD pipeline',
];

const messageTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function MessageBubble({ message }: { message: ProjectChatMessage }) {
    const isUser = message.role === 'user';

    return (
        <li className={cn('flex items-start gap-2', isUser && 'justify-end')}>
            {!isUser && <Bot className="mt-2.5 size-4 shrink-0 text-ai-text" aria-hidden="true" />}
            <div className={cn(
                'max-w-[88%] rounded-xl px-3 py-2 text-sm leading-relaxed wrap-anywhere text-copy-primary',
                isUser ? 'bg-ai/20' : 'bg-elevated',
            )}>
                <div className="mb-1 flex flex-wrap items-baseline gap-x-2 text-xs text-copy-secondary">
                    <span className="font-medium">{message.authorName}</span>
                    <time dateTime={message.createdAt}>{messageTime.format(new Date(message.createdAt))}</time>
                </div>
                <p className="whitespace-pre-wrap">{message.content}</p>
            </div>
        </li>
    );
}

export function EditorAiPanel({ id, isOpen, onClose, ai }: EditorAiPanelProps) {
    const titleId = useId();
    const composerId = useId();
    const statusId = useId();
    const specsHintId = useId();
    const panelRef = useRef<HTMLElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const composerRef = useRef<HTMLTextAreaElement>(null);
    const chatRef = useRef<HTMLDivElement>(null);
    const atBottom = useRef(true);
    const olderOffset = useRef<{ height: number; top: number } | null>(null);
    const request = useRef<{ prompt: string; id: string } | null>(null);
    const isSubmitting = useRef(false);
    const [tab, setTab] = useState('architect');
    const [draft, setDraft] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [sendError, setSendError] = useState<string | null>(null);
    const busy = ai.active || submitting;
    const firstMessage = ai.messages[0]?.id;
    const lastMessage = ai.messages.at(-1)?.id;

    useEffect(() => {
        if (!isOpen) return;
        closeButtonRef.current?.focus({ preventScroll: true });

        const viewport = window.visualViewport;
        const panel = panelRef.current;
        if (!viewport || !panel) return;

        function fitVisibleViewport() {
            if (!viewport || !panel) return;
            const availableHeight = viewport.height + viewport.offsetTop - panel.getBoundingClientRect().top - 12;
            panel.style.maxHeight = `${Math.max(0, availableHeight)}px`;
        }

        fitVisibleViewport();
        viewport.addEventListener('resize', fitVisibleViewport);
        viewport.addEventListener('scroll', fitVisibleViewport);
        return () => {
            viewport.removeEventListener('resize', fitVisibleViewport);
            viewport.removeEventListener('scroll', fitVisibleViewport);
            panel.style.removeProperty('max-height');
        };
    }, [isOpen]);

    useLayoutEffect(() => {
        const chat = chatRef.current;
        if (!isOpen || tab !== 'architect' || !chat) return;

        if (olderOffset.current && !ai.loadingOlder) {
            const { height, top } = olderOffset.current;
            olderOffset.current = null;
            chat.scrollTop = top + (chat.scrollHeight - height);
        } else if (atBottom.current) {
            chat.scrollTop = chat.scrollHeight;
        }
    }, [isOpen, tab, firstMessage, lastMessage, ai.loadingOlder]);

    function changeDraft(value: string) {
        setDraft(value);
        setSendError(null);
        if (request.current?.prompt !== value.trim()) request.current = null;
    }

    async function sendMessage() {
        const prompt = draft.trim();
        if (!prompt || ai.active || isSubmitting.current) return;
        request.current ??= { prompt, id: crypto.randomUUID() };
        isSubmitting.current = true;
        setSubmitting(true);
        setSendError(null);
        const error = await ai.submit(prompt, request.current.id);
        isSubmitting.current = false;
        setSubmitting(false);
        if (error) {
            setSendError(error);
        } else {
            request.current = null;
            setDraft('');
            atBottom.current = true;
            if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
        }
    }

    return (
        <aside
            id={id}
            ref={panelRef}
            aria-labelledby={titleId}
            inert={!isOpen}
            className={cn(
                'absolute inset-y-3 right-3 z-10 flex w-80 max-w-[calc(100%-1.5rem)] flex-col gap-3 overflow-hidden rounded-2xl border border-surface-border bg-surface/95 p-3 shadow-lg backdrop-blur-sm motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out sm:p-4',
                !isOpen && 'translate-x-[calc(100%+1.5rem)]',
            )}
        >
            <div className="flex shrink-0 items-center justify-between gap-3">
                <h2 id={titleId} className="flex items-center gap-2 font-semibold">
                    <Bot className="size-5 text-ai-text" aria-hidden="true" />
                    AI Workspace
                </h2>
                <Button ref={closeButtonRef} type="button" variant="ghost" size="icon" aria-label="Close AI Workspace" onClick={onClose}>
                    <X className="size-5" aria-hidden="true" />
                </Button>
            </div>

            <Tabs value={tab} onValueChange={setTab} className="min-h-0 flex-1">
                <TabsList aria-label="AI Workspace" className="w-full shrink-0">
                    <TabsTrigger value="architect">AI Architect</TabsTrigger>
                    <TabsTrigger value="specs">Specs</TabsTrigger>
                </TabsList>

                <TabsContent value="architect" className="min-h-0 data-[state=active]:flex data-[state=active]:flex-col">
                    <div
                        ref={chatRef}
                        className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2"
                        onScroll={({ currentTarget }) => {
                            atBottom.current = currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight < 40;
                        }}
                    >
                        {ai.chatError && (
                            <div className="flex flex-wrap items-center gap-2 py-1 text-xs text-error">
                                <p role="status">Chat history could not load.</p>
                                <Button type="button" variant="outline" size="xs" onClick={ai.refreshChat}>Retry</Button>
                            </div>
                        )}
                        {!ai.chatLoaded && !ai.chatError && <p role="status" className="text-sm text-copy-muted">Loading chat…</p>}
                        {ai.previousCursor && (
                            <Button type="button" variant="ghost" size="sm" disabled={ai.loadingOlder} onClick={() => {
                                const chat = chatRef.current;
                                if (chat) olderOffset.current = { height: chat.scrollHeight, top: chat.scrollTop };
                                void ai.loadOlder();
                            }}>
                                {ai.loadingOlder ? 'Loading earlier messages…' : 'Load earlier messages'}
                            </Button>
                        )}
                        <div role="log" aria-label="Chat messages" className="py-1">
                            <ul className="flex flex-col gap-3">
                                {ai.messages.map((message) => <MessageBubble key={message.id} message={message} />)}
                            </ul>
                        </div>
                        {ai.chatLoaded && ai.messages.length === 0 && (
                            <div className="flex flex-col items-start gap-2" aria-label="Starter prompts">
                                <p className="text-sm text-copy-secondary">What system would you like to design?</p>
                                {starterPrompts.map((prompt) => (
                                    <Button
                                        key={prompt}
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={busy}
                                        className="h-auto max-w-full justify-start rounded-xl px-2.5 py-1.5 text-left whitespace-normal"
                                        onClick={() => {
                                            changeDraft(prompt);
                                            composerRef.current?.focus();
                                        }}
                                    >
                                        {prompt}
                                        <ArrowRight className="size-3.5 text-ai-text" aria-hidden="true" />
                                    </Button>
                                ))}
                            </div>
                        )}
                    </div>
                    <div className="shrink-0 space-y-2 border-t border-surface-border pt-3">
                        <div id={statusId} role="status" aria-live="polite" className="text-xs text-ai-text empty:hidden">
                            {ai.active ? ai.phaseText : submitting ? 'Submitting design…' : ai.run?.status === 'completed' ? ai.phaseText : null}
                        </div>
                        {ai.run?.failureReason && <p role="status" className="text-xs text-error">{ai.run.failureReason}</p>}
                        {ai.runError && <p role="status" className="text-xs text-copy-muted">The latest design status is unavailable.</p>}
                        {sendError && <p role="alert" className="text-xs text-error">{sendError}</p>}
                        <form className="flex items-end gap-2" onSubmit={(event) => {
                            event.preventDefault();
                            void sendMessage();
                        }}>
                            <label htmlFor={composerId} className="sr-only">Message AI Architect</label>
                            <Textarea
                                ref={composerRef}
                                id={composerId}
                                rows={1}
                                maxLength={4000}
                                placeholder="Describe your system…"
                                value={draft}
                                readOnly={busy}
                                aria-disabled={busy}
                                aria-describedby={statusId}
                                className="max-h-[min(7rem,30dvh)] min-h-9 min-w-0 flex-1 resize-none overflow-y-auto text-copy-primary"
                                onChange={(event) => changeDraft(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
                                    event.preventDefault();
                                    void sendMessage();
                                }}
                            />
                            <Button type="submit" size="icon" aria-label="Send message" disabled={busy || !draft.trim()} className="bg-ai text-copy-primary hover:bg-ai/85">
                                {busy ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
                            </Button>
                        </form>
                    </div>
                </TabsContent>

                <TabsContent value="specs" className="min-h-0 space-y-3 overflow-y-auto overscroll-contain py-2">
                    <Button type="button" disabled aria-describedby={specsHintId} className="bg-ai text-copy-primary">
                        Generate Spec
                    </Button>
                    <p id={specsHintId} className="text-xs leading-relaxed text-copy-muted">Spec generation and downloads will be available in a later feature.</p>
                    <Card className="gap-3 rounded-2xl border-surface-border bg-elevated py-4">
                        <CardHeader className="gap-1 px-3">
                            <p className="text-xs font-medium text-ai-text">Example spec</p>
                            <CardTitle className="flex items-center gap-2 text-sm text-copy-primary">
                                <FileText className="size-4 shrink-0" aria-hidden="true" />
                                CI/CD Pipeline
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3 px-3">
                            <pre className="rounded-xl bg-base p-2 font-mono text-xs leading-relaxed text-copy-muted wrap-anywhere whitespace-pre-wrap">{'## Deployment\nBuild and test each commit. Deploy the verified image to staging before production.'}</pre>
                            <Button type="button" variant="outline" size="sm" disabled aria-describedby={specsHintId}>
                                <Download aria-hidden="true" />
                                Download
                            </Button>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </aside>
    );
}
