import { ArrowRight, ArrowUp, Bot, Download, FileText, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

interface EditorAiPanelProps {
    id: string;
    isOpen: boolean;
    onClose: () => void;
}

interface ChatMessage {
    role: 'assistant' | 'user';
    text: string;
}

const starterPrompts = [
    'Design an e-commerce backend',
    'Create a chat app architecture',
    'Build a CI/CD pipeline',
];

const exampleMessage: ChatMessage = {
    role: 'assistant',
    text: 'What system would you like to design?',
};

function MessageBubble({ message }: { message: ChatMessage }) {
    const isUser = message.role === 'user';

    return (
        <li className={cn('flex items-start gap-2', isUser && 'justify-end')}>
            {!isUser && <Bot className="mt-2.5 size-4 shrink-0 text-ai-text" aria-hidden="true" />}
            <div className={cn(
                'max-w-[88%] rounded-xl px-3 py-2 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap text-copy-primary',
                isUser ? 'bg-ai/20' : 'bg-elevated',
            )}>
                <span className="sr-only">{isUser ? 'You: ' : 'AI Architect: '}</span>
                {message.text}
            </div>
        </li>
    );
}

export function EditorAiPanel({ id, isOpen, onClose }: EditorAiPanelProps) {
    const titleId = useId();
    const composerId = useId();
    const specsHintId = useId();
    const panelRef = useRef<HTMLElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const composerRef = useRef<HTMLTextAreaElement>(null);
    const chatRef = useRef<HTMLDivElement>(null);
    const [tab, setTab] = useState('architect');
    const [draft, setDraft] = useState('');
    const [messages, setMessages] = useState<ChatMessage[]>([]);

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

    useEffect(() => {
        if (isOpen && tab === 'architect' && messages.length > 0 && chatRef.current) {
            chatRef.current.scrollTop = chatRef.current.scrollHeight;
        }
    }, [isOpen, tab, messages.length]);

    function sendMessage() {
        const text = draft.trim();
        if (!text) return;
        setMessages((previous) => [...previous, { role: 'user', text }]);
        setDraft('');
        composerRef.current?.focus({ preventScroll: true });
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
                    <p className="py-2 text-xs leading-relaxed text-copy-muted">Chat preview. AI replies will be available in a later feature.</p>
                    <div ref={chatRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2">
                        <div role="log" aria-label="Chat messages">
                            <ul className="flex flex-col gap-3">
                                <MessageBubble message={exampleMessage} />
                                {messages.map((message, index) => <MessageBubble key={index} message={message} />)}
                            </ul>
                        </div>
                        {messages.length === 0 && (
                            <div className="mt-4 flex flex-col items-start gap-2" aria-label="Starter prompts">
                                {starterPrompts.map((prompt) => (
                                    <Button
                                        key={prompt}
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-auto max-w-full justify-start rounded-xl px-2.5 py-1.5 text-left whitespace-normal"
                                        onClick={() => {
                                            setDraft(prompt);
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
                    <form className="flex shrink-0 items-end gap-2 border-t border-surface-border pt-3" onSubmit={(event) => {
                        event.preventDefault();
                        sendMessage();
                    }}>
                        <label htmlFor={composerId} className="sr-only">Message AI Architect</label>
                        <Textarea
                            ref={composerRef}
                            id={composerId}
                            rows={1}
                            placeholder="Describe your system…"
                            value={draft}
                            className="max-h-[min(7rem,30dvh)] min-h-9 min-w-0 flex-1 resize-none overflow-y-auto text-copy-primary"
                            onChange={(event) => setDraft(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
                                event.preventDefault();
                                sendMessage();
                            }}
                        />
                        <Button type="submit" size="icon" aria-label="Send message" disabled={!draft.trim()} className="bg-ai text-copy-primary hover:bg-ai/85">
                            <ArrowUp aria-hidden="true" />
                        </Button>
                    </form>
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
