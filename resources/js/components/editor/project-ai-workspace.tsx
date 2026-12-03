import { Suspense, lazy } from 'react';
import { EditorAiPanel } from './editor-ai-panel';
import type { CanvasTemplate } from './starter-templates';
import { useProjectAi, type ProjectAiUrls } from './use-project-ai';

const ProjectCanvas = lazy(() => import('./canvas/project-canvas'));

export interface ProjectWorkspaceUrls extends ProjectAiUrls {
    collaboratorsUrl: string;
    roomTokenUrl: string;
    memberId: string;
}

interface ProjectAiWorkspaceProps {
    workspace: ProjectWorkspaceUrls;
    memberName: string;
    starterTemplate: CanvasTemplate | null;
    onStarterHandled: () => void;
    panelId: string;
    isPanelOpen: boolean;
    onClosePanel: () => void;
}

export function ProjectAiWorkspace({
    workspace, memberName, starterTemplate, onStarterHandled, panelId, isPanelOpen, onClosePanel,
}: ProjectAiWorkspaceProps) {
    const ai = useProjectAi(workspace, isPanelOpen);

    return (
        <>
            <Suspense fallback={<main aria-label="Editor canvas" className="h-full bg-base" aria-busy="true" />}>
                <ProjectCanvas
                    tokenUrl={workspace.roomTokenUrl}
                    memberId={workspace.memberId}
                    memberName={memberName}
                    starterTemplate={starterTemplate}
                    onStarterHandled={onStarterHandled}
                    onAiSignal={ai.receiveRoomSignal}
                    aiActivity={ai.active ? ai.phaseText : null}
                />
            </Suspense>
            <EditorAiPanel id={panelId} isOpen={isPanelOpen} onClose={onClosePanel} ai={ai} />
        </>
    );
}
