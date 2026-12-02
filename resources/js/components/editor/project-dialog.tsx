import { useId } from 'react';
import { EditorDialogContent } from '@/components/editor/editor-dialog-content';
import { StarterTemplatePreview } from '@/components/editor/starter-template-preview';
import { CANVAS_TEMPLATES } from '@/components/editor/starter-templates';
import type { useProjectDialogs } from '@/components/editor/use-project-dialogs';
import { Button } from '@/components/ui/button';
import { Dialog, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

interface ProjectDialogProps {
    state: ReturnType<typeof useProjectDialogs>;
    onTriggerRemoved: () => void;
}

export function ProjectDialog({ state, onTriggerRemoved }: ProjectDialogProps) {
    const inputId = useId();
    const templateId = useId();
    const { dialog, name, nameError, isSubmitting, selectedTemplate, close, submit } = state;
    if (!dialog) {
        return null;
    }

    const isDelete = dialog.type === 'delete';
    const title = { create: 'Create Project', rename: 'Rename Project', delete: 'Delete Project' }[dialog.type];
    const description = dialog.type === 'create'
        ? 'Give your new architecture workspace a name.'
        : dialog.type === 'rename'
            ? `Choose a new name for “${dialog.project.name}”.`
            : `Delete “${dialog.project.name}”? This permanently deletes the project.`;

    return (
        <Dialog open onOpenChange={close}>
            <EditorDialogContent
                title={title}
                description={description}
                className="max-h-[calc(100dvh-2rem)] overflow-y-auto break-words"
                showCloseButton={!isSubmitting}
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    if (state.trigger.current?.isConnected) {
                        state.trigger.current.focus();
                    } else {
                        onTriggerRemoved();
                    }
                }}
            >
                <form
                    className="grid min-w-0 gap-4"
                    noValidate
                    onSubmit={(event) => {
                        event.preventDefault();
                        submit();
                    }}
                    aria-busy={isSubmitting}
                >
                    {!isDelete && (
                        <div className="grid min-w-0 gap-2">
                            <label htmlFor={inputId} className="text-sm font-medium">Project name</label>
                            <Input
                                id={inputId}
                                name="name"
                                type="text"
                                value={name}
                                required
                                readOnly={isSubmitting}
                                aria-invalid={Boolean(nameError)}
                                aria-describedby={nameError ? `${inputId}-error` : undefined}
                                onChange={(event) => state.setName(event.target.value)}
                                className="text-copy-primary caret-brand autofill:[-webkit-text-fill-color:var(--text-primary)] autofill:inset-shadow-[0_0_0_1000px_var(--bg-elevated)]"
                            />
                            {nameError && (
                                <p id={`${inputId}-error`} role="alert" className="text-sm text-error">{nameError}</p>
                            )}
                        </div>
                    )}
                    {dialog.type === 'create' && (
                        <div className="grid min-w-0 gap-2">
                            <label htmlFor={templateId} className="text-sm font-medium">Starter template</label>
                            <select
                                id={templateId}
                                className="h-9 w-full rounded-xl border border-input bg-subtle px-3 text-sm text-copy-primary scheme-dark outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
                                value={selectedTemplate?.id ?? ''}
                                disabled={isSubmitting}
                                aria-describedby={selectedTemplate ? `${templateId}-description` : undefined}
                                onChange={(event) => {
                                    const id = event.target.value;
                                    state.setSelectedTemplate(CANVAS_TEMPLATES.find((template) => template.id === id) ?? null);
                                }}
                            >
                                <option value="">Blank canvas</option>
                                {CANVAS_TEMPLATES.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
                            </select>
                            {selectedTemplate && (
                                <div className="grid items-center gap-3 rounded-2xl border border-surface-border bg-surface p-3 sm:grid-cols-2">
                                    <StarterTemplatePreview graph={selectedTemplate.graph} />
                                    <p id={`${templateId}-description`} className="text-sm text-copy-muted">{selectedTemplate.description}</p>
                                </div>
                            )}
                        </div>
                    )}
                    <DialogFooter>
                        <Button type="button" variant="outline" disabled={isSubmitting} onClick={close}>Cancel</Button>
                        <Button
                            type="submit"
                            variant={isDelete ? 'destructive' : 'default'}
                            disabled={isSubmitting}
                        >
                            {title}
                        </Button>
                    </DialogFooter>
                </form>
            </EditorDialogContent>
        </Dialog>
    );
}
