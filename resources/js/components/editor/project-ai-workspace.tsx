import { Suspense, lazy, useCallback, useState } from 'react';
import { EditorAiPanel } from './editor-ai-panel';
import type { CanvasTemplate } from './starter-templates';
import { useProjectAi, type ProjectAiSignal, type ProjectAiUrls } from './use-project-ai';
import { useProjectSpecs, type ProjectSpecUrls, type SpecCanvasAvailability } from './use-project-specs';

const ProjectCanvas = lazy(() => import('./canvas/project-canvas'));

export interface ProjectWorkspaceUrls extends ProjectAiUrls, ProjectSpecUrls {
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
    const specs = useProjectSpecs(workspace);
    const [specAvailability, setSpecAvailability] = useState<SpecCanvasAvailability>('connecting');
    const receiveAiSignal = ai.receiveRoomSignal;
    const receiveSpecSignal = specs.receiveRoomSignal;
    const receiveRoomSignal = useCallback((signal: ProjectAiSignal) => {
        receiveAiSignal(signal);
        receiveSpecSignal(signal);
    }, [receiveAiSignal, receiveSpecSignal]);

    return (
        <>
            <Suspense fallback={<main aria-label="Editor canvas" className="h-full bg-base" aria-busy="true" />}>
                <ProjectCanvas
                    tokenUrl={workspace.roomTokenUrl}
                    memberId={workspace.memberId}
                    memberName={memberName}
                    starterTemplate={starterTemplate}
                    onStarterHandled={onStarterHandled}
                    onAiSignal={receiveRoomSignal}
                    aiActivity={ai.active ? ai.phaseText : null}
                    onSpecAvailabilityChange={setSpecAvailability}
                />
            </Suspense>
            <EditorAiPanel id={panelId} isOpen={isPanelOpen} onClose={onClosePanel} ai={ai}
                specs={specs} specAvailability={specAvailability} />
        </>
    );
}
