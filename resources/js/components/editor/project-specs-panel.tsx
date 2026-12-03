import { Download, FileText, LoaderCircle } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { readSpecPreview, type ProjectSpec, type SpecCanvasAvailability, type useProjectSpecs } from './use-project-specs';

interface ProjectSpecsPanelProps {
    isVisible: boolean;
    availability: SpecCanvasAvailability;
    specs: ReturnType<typeof useProjectSpecs>;
}

const canvasHints: Record<SpecCanvasAvailability, string | null> = {
    connecting: 'Connect to the live canvas to generate a spec.',
    unavailable: 'Reconnect to the canvas before generating a spec.',
    saving: 'Wait for the canvas to finish saving.',
    failed: 'Wait for the canvas save to recover before generating a spec.',
    empty: 'Add at least one node to the canvas to generate a spec.',
    ready: null,
};

const specTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function SpecPreview({ spec }: { spec: ProjectSpec }) {
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState<{ html: string } | { error: true } | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        void readSpecPreview(spec.previewUrl, controller.signal).then(
            (html) => { if (!controller.signal.aborted) setResult({ html }); },
            () => { if (!controller.signal.aborted) setResult({ error: true }); },
        );
        return () => controller.abort();
    }, [attempt, spec.previewUrl]);

    if (!result) return <p role="status" className="text-sm text-copy-muted">Loading preview…</p>;

    if ('error' in result) {
        return (
            <div className="flex flex-wrap items-center gap-2">
                <p role="alert" className="text-sm text-error">The spec preview could not load.</p>
                <Button type="button" variant="outline" size="sm" onClick={() => {
                    setResult(null);
                    setAttempt((count) => count + 1);
                }}>Retry</Button>
            </div>
        );
    }

    return (
        <div
            className={cn(
                'min-h-0 min-w-0 space-y-3 overflow-auto overscroll-contain rounded-xl bg-base p-4 text-sm leading-relaxed wrap-anywhere text-copy-secondary',
                '[&_h1]:text-xl [&_h2]:text-lg [&_h3]:text-base [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold [&_:is(h1,h2,h3,h4,h5,h6)]:text-copy-primary',
                '[&_a]:text-brand [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-surface-border [&_blockquote]:pl-3',
                '[&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5',
                '[&_code]:font-mono [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-elevated [&_pre]:p-3',
                '[&_:is(th,td)]:border [&_:is(th,td)]:border-surface-border [&_:is(th,td)]:px-2 [&_:is(th,td)]:py-1',
            )}
            tabIndex={0}
            aria-label="Spec content"
            // Laravel renders this Markdown with raw HTML stripped and unsafe URLs disabled.
            dangerouslySetInnerHTML={{ __html: result.html }}
        />
    );
}

export function ProjectSpecsPanel({ isVisible, availability, specs }: ProjectSpecsPanelProps) {
    const hintId = useId();
    const statusId = useId();
    const previewTrigger = useRef<HTMLButtonElement | null>(null);
    const focusFallback = useRef<HTMLHeadingElement>(null);
    const [preview, setPreview] = useState<ProjectSpec | null>(null);
    const { openList } = specs;
    const hint = canvasHints[availability];
    const busy = specs.pending || specs.active;
    const canSubmit = availability === 'ready' && specs.runLoaded && !specs.runError && !busy;

    useEffect(() => {
        if (isVisible) {
            openList();
        } else {
            setPreview(null);
        }
    }, [isVisible, openList]);

    return (
        <div className="flex min-h-0 flex-col gap-3 py-2">
            <div className="shrink-0 space-y-2">
                <Button type="button" disabled={!canSubmit} aria-describedby={hint ? hintId : statusId}
                    className="bg-ai text-copy-primary hover:bg-ai/85" onClick={() => void specs.submit()}>
                    {busy && <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />}
                    {specs.pending ? 'Submitting…' : specs.uncertain ? 'Retry submission' : specs.run?.status === 'failed' ? 'Retry generation' : 'Generate Spec'}
                </Button>
                {hint && <p id={hintId} className="text-xs text-copy-muted">{hint}</p>}
                <p id={statusId} role="status" aria-live="polite" className="text-xs text-ai-text empty:hidden">
                    {specs.pending ? 'Submitting spec request…' : specs.phaseLabel ?? (!specs.runLoaded && !specs.runError ? 'Checking spec status…' : null)}
                </p>
                {specs.run?.failureReason && <p className="text-xs text-error">{specs.run.failureReason}</p>}
                {specs.submitError && <p role="alert" className="text-xs text-error">{specs.submitError}</p>}
                {specs.runError && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-error">
                        <p role="status">The current spec status could not load.</p>
                        <Button type="button" size="xs" variant="outline" onClick={specs.refreshRun}>Retry status</Button>
                    </div>
                )}
            </div>

            <div className="min-h-0 space-y-2 overflow-y-auto overscroll-contain border-t border-surface-border pt-3" aria-busy={specs.listLoading}>
                <h3 ref={focusFallback} tabIndex={-1} className="text-sm font-medium text-copy-primary">Published specs</h3>
                {specs.listError && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-error">
                        <p role="status">{specs.listError === 'earlier' ? 'Earlier specs could not load.' : 'Specs could not load.'}</p>
                        <Button type="button" size="xs" variant="outline" onClick={specs.retryList}>Retry</Button>
                    </div>
                )}
                {!specs.list && !specs.listError && <p role="status" className="text-sm text-copy-muted">Loading specs…</p>}
                {specs.list?.specs.length === 0 && !specs.listError && (
                    <p className="text-sm text-copy-muted">Generate a spec to see it here.</p>
                )}
                <ul className="space-y-2">
                    {specs.list?.specs.map((spec) => (
                        <li key={spec.id} className="grid grid-cols-[1fr_auto] items-start gap-2 rounded-xl border border-surface-border bg-elevated p-2.5">
                            <div className="min-w-0">
                                <p className="flex items-start gap-1.5 text-xs font-medium wrap-anywhere text-copy-primary">
                                    <FileText className="size-3.5 shrink-0 text-ai-text" aria-hidden="true" />
                                    <span>{spec.filename}</span>
                                </p>
                                <time className="mt-1 block text-xs text-copy-muted" dateTime={spec.createdAt}>
                                    {specTime.format(new Date(spec.createdAt))}
                                </time>
                            </div>
                            <div className="flex items-center gap-1">
                                <Button type="button" variant="outline" size="xs" aria-label={'Preview ' + spec.filename} onClick={(event) => {
                                    previewTrigger.current = event.currentTarget;
                                    setPreview(spec);
                                }}>
                                    Preview
                                </Button>
                                <Button asChild variant="outline" size="icon-xs">
                                    <a href={spec.downloadUrl} aria-label={'Download ' + spec.filename}>
                                        <Download aria-hidden="true" />
                                    </a>
                                </Button>
                            </div>
                        </li>
                    ))}
                </ul>
                {specs.list?.nextCursor && (
                    <Button type="button" variant="ghost" size="sm" disabled={specs.listLoading} onClick={specs.loadEarlier}>
                        {specs.listLoading ? 'Loading…' : 'Load earlier specs'}
                    </Button>
                )}
            </div>

            <Dialog open={isVisible && preview !== null} onOpenChange={(open) => { if (!open) setPreview(null); }}>
                <DialogContent
                    className="flex max-h-[min(85dvh,48rem)] min-w-0 flex-col overflow-hidden rounded-3xl border-surface-border bg-surface p-4 sm:max-w-2xl sm:p-6"
                    onEscapeKeyDown={(event) => {
                        event.preventDefault();
                        setPreview(null);
                    }}
                    onCloseAutoFocus={(event) => {
                        event.preventDefault();
                        const trigger = previewTrigger.current;
                        if (trigger?.isConnected) trigger.focus();
                        else focusFallback.current?.focus();
                    }}
                >
                    {isVisible && preview && (
                        <>
                            <DialogHeader className="shrink-0 pr-7">
                                <DialogTitle className="text-left wrap-anywhere">{preview.filename}</DialogTitle>
                                <DialogDescription className="text-left">Technical specification</DialogDescription>
                            </DialogHeader>
                            <SpecPreview key={preview.id} spec={preview} />
                            <DialogFooter className="shrink-0">
                                <Button asChild variant="outline">
                                    <a href={preview.downloadUrl}><Download aria-hidden="true" />Download Markdown</a>
                                </Button>
                            </DialogFooter>
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}
