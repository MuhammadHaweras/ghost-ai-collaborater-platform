import { Head } from '@inertiajs/react';
import { Plus, Workflow } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { EditorAiPanel } from '@/components/editor/editor-ai-panel';
import { EditorNavbar } from '@/components/editor/editor-navbar';
import { ProjectDialog } from '@/components/editor/project-dialog';
import { ProjectSidebar } from '@/components/editor/project-sidebar';
import { useProjectDialogs, type EditorProject } from '@/components/editor/use-project-dialogs';
import { Button } from '@/components/ui/button';
import type { AuthenticatedPageProps } from '@/types/auth';

interface EditorProps extends AuthenticatedPageProps {
    projects: EditorProject[];
    sharedProjects: EditorProject[];
    activeProject: EditorProject | null;
}

export default function Editor({ auth, projects, sharedProjects, activeProject }: EditorProps) {
    const [openPanel, setOpenPanel] = useState<'projects' | 'ai' | null>(null);
    const sidebarId = useId();
    const aiPanelId = useId();
    const toggleButtonRef = useRef<HTMLButtonElement>(null);
    const aiToggleRef = useRef<HTMLButtonElement>(null);
    const isSidebarOpen = openPanel === 'projects';
    const isAiPanelOpen = activeProject !== null && openPanel === 'ai';
    const activeProjectId = activeProject?.id ?? null;
    const projectDialogs = useProjectDialogs(activeProjectId);

    function closeSidebar() {
        setOpenPanel(null);
        toggleButtonRef.current?.focus();
    }

    function closeAiPanel() {
        setOpenPanel(null);
        aiToggleRef.current?.focus();
    }

    return (
        <div
            className="flex h-dvh flex-col bg-base text-copy-primary"
            onKeyDown={(event) => {
                if (isAiPanelOpen && event.key === 'Escape' && !event.defaultPrevented) {
                    event.preventDefault();
                    closeAiPanel();
                }
            }}
        >
            <Head title={activeProject?.name ?? 'Editor'} />
            <EditorNavbar
                accountName={auth.user.name}
                isSidebarOpen={isSidebarOpen}
                sidebarId={sidebarId}
                onToggleSidebar={() => setOpenPanel((panel) => panel === 'projects' ? null : 'projects')}
                toggleButtonRef={toggleButtonRef}
                workspace={activeProject ? {
                    name: activeProject.name,
                    aiPanelId,
                    isAiPanelOpen,
                    onToggleAiPanel: () => isAiPanelOpen ? closeAiPanel() : setOpenPanel('ai'),
                    aiToggleRef,
                } : undefined}
            />
            <div className="relative isolate min-h-0 flex-1 overflow-hidden">
                {(isSidebarOpen || isAiPanelOpen) && (
                    <button
                        type="button"
                        tabIndex={-1}
                        aria-label={isSidebarOpen ? 'Dismiss projects sidebar' : 'Dismiss AI panel'}
                        className="absolute inset-0 z-10 bg-base/65 md:hidden"
                        onClick={isSidebarOpen ? closeSidebar : closeAiPanel}
                    />
                )}
                <ProjectSidebar
                    id={sidebarId}
                    isOpen={isSidebarOpen}
                    onClose={closeSidebar}
                    projects={projects}
                    sharedProjects={sharedProjects}
                    activeProjectId={activeProjectId}
                    onOpenDialog={projectDialogs.open}
                />
                <main aria-label={activeProject ? 'Editor canvas' : 'Project picker'} className="grid h-full place-items-center overflow-y-auto px-6 py-8 text-center">
                    {activeProject ? (
                        <div className="flex flex-col items-center gap-3">
                            <div className="rounded-2xl border border-surface-border bg-surface p-3 text-copy-muted">
                                <Workflow className="size-8" aria-hidden="true" />
                            </div>
                            <h2 className="text-base font-semibold">Design canvas</h2>
                            <p className="text-sm text-copy-muted">Your architecture diagram will appear here.</p>
                        </div>
                    ) : (
                        <div className="flex max-w-2xl flex-col items-center gap-3">
                            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Create a project or open an existing one</h1>
                            <p className="text-sm text-copy-muted sm:text-base">Start a new architecture workspace, or choose a project from the sidebar.</p>
                            <Button type="button" className="mt-2" onClick={(event) => projectDialogs.open({ type: 'create' }, event.currentTarget)}>
                                <Plus className="size-5" aria-hidden="true" />
                                New Project
                            </Button>
                        </div>
                    )}
                </main>
                {activeProject && <EditorAiPanel id={aiPanelId} isOpen={isAiPanelOpen} onClose={closeAiPanel} />}
            </div>
            <ProjectDialog state={projectDialogs} onTriggerRemoved={() => toggleButtonRef.current?.focus()} />
        </div>
    );
}
