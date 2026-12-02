import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import type { RoomStatus } from './canvas/use-project-room';
import { EditorDialogContent } from './editor-dialog-content';
import { StarterTemplatePreview } from './starter-template-preview';
import { CANVAS_TEMPLATES, type CanvasTemplate } from './starter-templates';

const unavailableText: Record<RoomStatus, string> = {
    connecting: 'Connecting to the project room. Import will be available after the canvas syncs.',
    disconnected: 'The project room is disconnected. Reconnect to import a template.',
    'access-denied': 'Access to the project room was denied. Import is unavailable.',
    synced: 'Canvas editing is unavailable. Import will be available when editing resumes.',
};

export interface StarterTemplatesDialogControls {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    triggerRef: RefObject<HTMLButtonElement | null>;
}

interface StarterTemplatesDialogProps extends StarterTemplatesDialogControls {
    status: RoomStatus;
    canEdit: boolean;
    onImport: (template: CanvasTemplate, confirmed: boolean) => 'imported' | 'confirmation-required' | 'unavailable';
}

export function StarterTemplatesDialog({ isOpen, onOpenChange, triggerRef, status, canEdit, onImport }: StarterTemplatesDialogProps) {
    const [pendingTemplate, setPendingTemplate] = useState<CanvasTemplate | null>(null);
    const cancelButton = useRef<HTMLButtonElement>(null);
    const gallery = useRef<HTMLDivElement>(null);
    const importButton = useRef<HTMLButtonElement | null>(null);

    useLayoutEffect(() => {
        if (pendingTemplate) {
            cancelButton.current?.focus();
        } else if (importButton.current) {
            if (importButton.current.disabled) gallery.current?.focus();
            else importButton.current.focus();
            importButton.current = null;
        }
    }, [pendingTemplate]);

    function changeOpen(open: boolean) {
        if (!open) {
            importButton.current = null;
            setPendingTemplate(null);
        }
        onOpenChange(open);
    }

    function selectTemplate(template: CanvasTemplate, button: HTMLButtonElement) {
        const result = onImport(template, false);
        if (result === 'imported') changeOpen(false);
        if (result === 'confirmation-required') {
            importButton.current = button;
            setPendingTemplate(template);
        }
    }

    return (
        <Dialog open={isOpen} onOpenChange={changeOpen}>
            <EditorDialogContent
                title={pendingTemplate ? 'Replace the shared canvas?' : 'Starter templates'}
                description={pendingTemplate
                    ? `Importing ${pendingTemplate.name} will replace the current nodes and connections for everyone in this project.`
                    : 'Choose a system design to import into this project.'}
                className={`flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden p-4 sm:p-6 ${pendingTemplate ? '' : 'sm:max-w-[58rem]'}`}
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    triggerRef.current?.focus();
                }}
                onEscapeKeyDown={(event) => {
                    if (!pendingTemplate) return;
                    event.preventDefault();
                    setPendingTemplate(null);
                }}
            >
                {!canEdit && <p role="status" className="rounded-xl border border-surface-border bg-surface px-3 py-2 text-sm text-copy-secondary">{unavailableText[status]}</p>}
                <div ref={gallery} hidden={pendingTemplate !== null} tabIndex={-1} className="min-h-0 overflow-y-auto overscroll-contain focus:outline-none">
                    <ul className="grid gap-3 p-1 sm:grid-cols-2 lg:grid-cols-3">
                        {CANVAS_TEMPLATES.map((template) => (
                            <li key={template.id} className="flex min-w-0 flex-col gap-3 rounded-2xl border border-surface-border bg-surface p-3">
                                <StarterTemplatePreview graph={template.graph} />
                                <div className="flex flex-1 flex-col gap-1">
                                    <h3 className="text-sm font-semibold">{template.name}</h3>
                                    <p className="text-sm text-copy-muted">{template.description}</p>
                                </div>
                                <Button type="button" size="sm" variant="outline" className="w-full rounded-xl" disabled={!canEdit} aria-label={`Import ${template.name}`} onClick={(event) => selectTemplate(template, event.currentTarget)}>
                                    Import template
                                </Button>
                            </li>
                        ))}
                    </ul>
                </div>
                {pendingTemplate && (
                    <div className="flex flex-wrap justify-end gap-2">
                        <Button ref={cancelButton} type="button" variant="outline" className="rounded-xl" onClick={() => setPendingTemplate(null)}>Cancel</Button>
                        <Button type="button" variant="destructive" className="rounded-xl" disabled={!canEdit} onClick={() => {
                            if (onImport(pendingTemplate, true) === 'imported') changeOpen(false);
                        }}>Replace canvas</Button>
                    </div>
                )}
            </EditorDialogContent>
        </Dialog>
    );
}
