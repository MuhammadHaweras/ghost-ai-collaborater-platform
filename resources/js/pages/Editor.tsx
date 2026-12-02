import { Head } from '@inertiajs/react';
import { Plus } from 'lucide-react';
import { Suspense, lazy, useEffect, useId, useRef, useState } from 'react';
import { EditorAiPanel } from '@/components/editor/editor-ai-panel';
import { EditorNavbar } from '@/components/editor/editor-navbar';
import { ProjectDialog } from '@/components/editor/project-dialog';
import { ProjectSidebar } from '@/components/editor/project-sidebar';
import { ShareDialog } from '@/components/editor/share-dialog';
import { useProjectDialogs, type EditorProject } from '@/components/editor/use-project-dialogs';
import { Button } from '@/components/ui/button';
import type { AuthenticatedPageProps } from '@/types/auth';

const ProjectCanvas = lazy(() => import('@/components/editor/canvas/project-canvas'));

interface EditorProps extends AuthenticatedPageProps {
    projects: EditorProject[];
    sharedProjects: EditorProject[];
    activeProject: EditorProject | null;
    workspace: { collaboratorsUrl: string; roomTokenUrl: string; memberId: string } | null;
}

export default function Editor({ auth, projects, sharedProjects, activeProject, workspace }: EditorProps) {
    const [openPanel, setOpenPanel] = useState<'projects' | 'ai' | null>(null);
    const sidebarId = useId();
    const aiPanelId = useId();
    const toggleButtonRef = useRef<HTMLButtonElement>(null);
    const aiToggleRef = useRef<HTMLButtonElement>(null);
    const templatesButtonRef = useRef<HTMLButtonElement>(null);
    const shareButtonRef = useRef<HTMLButtonElement>(null);
    const [sharingProjectId, setSharingProjectId] = useState<number | null>(null);
    const [templatesProjectId, setTemplatesProjectId] = useState<number | null>(null);
    const isSidebarOpen = openPanel === 'projects';
    const isAiPanelOpen = activeProject !== null && openPanel === 'ai';
    const activeProjectId = activeProject?.id ?? null;
    const projectDialogs = useProjectDialogs(activeProjectId);

    useEffect(() => {
        setTemplatesProjectId((projectId) => projectId === activeProjectId ? projectId : null);
    }, [activeProjectId]);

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
                workspace={activeProject && workspace ? {
                    name: activeProject.name,
                    aiPanelId,
                    isAiPanelOpen,
                    onToggleAiPanel: () => isAiPanelOpen ? closeAiPanel() : setOpenPanel('ai'),
                    aiToggleRef,
                    templatesButtonRef,
                    onOpenTemplates: () => setTemplatesProjectId(activeProject.id),
                    shareButtonRef,
                    onShare: () => setSharingProjectId(activeProject.id),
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
                {activeProject && workspace ? (
                    <Suspense fallback={<main aria-label="Editor canvas" className="h-full bg-base" aria-busy="true" />}>
                        <ProjectCanvas
                            key={activeProject.id}
                            tokenUrl={workspace.roomTokenUrl}
                            memberId={workspace.memberId}
                            memberName={auth.user.name}
                            starterTemplates={{
                                isOpen: templatesProjectId === activeProject.id,
                                onOpenChange: (open) => setTemplatesProjectId(open ? activeProject.id : null),
                                triggerRef: templatesButtonRef,
                            }}
                        />
                    </Suspense>
                ) : (
                    <main aria-label="Project picker" className="grid h-full place-items-center overflow-y-auto px-6 py-8 text-center">
                        <div className="flex max-w-2xl flex-col items-center gap-3">
                            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Create a project or open an existing one</h1>
                            <p className="text-sm text-copy-muted sm:text-base">Start a new architecture workspace, or choose a project from the sidebar.</p>
                            <Button type="button" className="mt-2" onClick={(event) => projectDialogs.open({ type: 'create' }, event.currentTarget)}>
                                <Plus className="size-5" aria-hidden="true" />
                                New Project
                            </Button>
                        </div>
                    </main>
                )}
                {activeProject && <EditorAiPanel id={aiPanelId} isOpen={isAiPanelOpen} onClose={closeAiPanel} />}
            </div>
            <ProjectDialog state={projectDialogs} onTriggerRemoved={() => toggleButtonRef.current?.focus()} />
            {activeProject && workspace && (
                <ShareDialog
                    key={activeProject.id}
                    isOpen={sharingProjectId === activeProject.id}
                    onOpenChange={(open) => setSharingProjectId(open ? activeProject.id : null)}
                    projectName={activeProject.name}
                    collaboratorsUrl={workspace.collaboratorsUrl}
                    triggerRef={shareButtonRef}
                />
            )}
        </div>
    );
}
