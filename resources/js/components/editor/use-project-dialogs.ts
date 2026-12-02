import { router, useForm } from '@inertiajs/react';
import { useCallback, useRef, useState } from 'react';
import type { CanvasTemplate } from './starter-templates';

export interface EditorProject {
    id: number;
    name: string;
}

export type ProjectDialogAction =
    | { type: 'create' }
    | { type: 'rename' | 'delete'; project: EditorProject };

export function useProjectDialogs(currentProjectId: number | null) {
    const [openedDialog, setOpenedDialog] = useState<{
        action: ProjectDialogAction;
        activeProjectId: number | null;
    } | null>(null);
    const [isOpeningWorkspace, setIsOpeningWorkspace] = useState(false);
    const [selectedTemplate, setSelectedTemplate] = useState<CanvasTemplate | null>(null);
    const [pendingTemplates, setPendingTemplates] = useState(() => new Map<number, CanvasTemplate>());
    const nameForm = useForm({ name: '' });
    const deleteForm = useForm({});
    const trigger = useRef<HTMLButtonElement | null>(null);
    const isSubmitting = nameForm.processing || deleteForm.processing || isOpeningWorkspace;

    function open(action: ProjectDialogAction, button: HTMLButtonElement) {
        if (isSubmitting) {
            return;
        }

        trigger.current = button;
        setSelectedTemplate(null);
        nameForm.setData('name', action.type === 'rename' ? action.project.name : '');
        nameForm.clearErrors();
        setOpenedDialog({ action, activeProjectId: currentProjectId });
    }

    function close() {
        if (!isSubmitting) {
            setOpenedDialog(null);
        }
    }

    const clearPendingTemplate = useCallback(() => {
        if (currentProjectId === null) return;

        setPendingTemplates((previous) => {
            if (!previous.has(currentProjectId)) return previous;

            const next = new Map(previous);
            next.delete(currentProjectId);
            return next;
        });
    }, [currentProjectId]);

    function submit() {
        if (!openedDialog || isSubmitting) {
            return;
        }

        const { action, activeProjectId } = openedDialog;

        function finish(projectId: number | null) {
            if (projectId === null) {
                setOpenedDialog(null);
                return;
            }

            setIsOpeningWorkspace(true);
            router.get(`/projects/${projectId}`, {}, {
                replace: true,
                preserveState: true,
                preserveScroll: true,
                onFinish: () => {
                    setOpenedDialog(null);
                    setIsOpeningWorkspace(false);
                },
            });
        }

        if (action.type === 'create') {
            nameForm.post('/projects', {
                onSuccess: ({ flash }) => {
                    const id = flash.createdProjectId;
                    if (typeof id === 'number' && selectedTemplate) {
                        setPendingTemplates((previous) => new Map(previous).set(id, selectedTemplate));
                    }
                    finish(typeof id === 'number' ? id : null);
                },
            });
            return;
        }

        const url = `/projects/${action.project.id}`;
        if (action.type === 'rename') {
            nameForm.patch(url, { replace: true, onSuccess: () => finish(activeProjectId) });
        } else {
            const nextProjectId = action.project.id === activeProjectId ? null : activeProjectId;
            deleteForm.delete(url, { replace: true, onSuccess: () => finish(nextProjectId) });
        }
    }

    return {
        dialog: openedDialog?.action ?? null,
        name: nameForm.data.name,
        nameError: nameForm.errors.name,
        setName: (name: string) => nameForm.setData('name', name),
        selectedTemplate,
        setSelectedTemplate,
        pendingTemplate: currentProjectId === null ? null : pendingTemplates.get(currentProjectId) ?? null,
        clearPendingTemplate,
        isSubmitting,
        trigger,
        open,
        close,
        submit,
    };
}
