import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface EditorAiPanelProps {
    id: string;
    isOpen: boolean;
    onClose: () => void;
}

export function EditorAiPanel({ id, isOpen, onClose }: EditorAiPanelProps) {
    const titleId = useId();
    const closeButtonRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (isOpen) {
            closeButtonRef.current?.focus({ preventScroll: true });
        }
    }, [isOpen]);

    return (
        <aside
            id={id}
            aria-labelledby={titleId}
            inert={!isOpen}
            className={cn(
                'absolute inset-y-3 right-3 z-10 flex w-80 max-w-[calc(100%-1.5rem)] flex-col gap-4 overflow-y-auto rounded-2xl border border-surface-border bg-surface/95 p-4 shadow-lg backdrop-blur-sm motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out',
                !isOpen && 'translate-x-[calc(100%+1.5rem)]',
            )}
        >
            <div className="flex shrink-0 items-center justify-between gap-3">
                <h2 id={titleId} className="font-semibold">AI assistant</h2>
                <Button ref={closeButtonRef} type="button" variant="ghost" size="icon" aria-label="Close AI assistant" onClick={onClose}>
                    <X className="size-5" aria-hidden="true" />
                </Button>
            </div>
            <p className="rounded-xl border border-dashed border-surface-border px-3 py-6 text-center text-sm text-copy-muted">
                Prompt-based architecture generation will be available here.
            </p>
        </aside>
    );
}
