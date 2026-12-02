import { Link, router } from '@inertiajs/react';
import { ChevronDown, LayoutTemplate, PanelLeftClose, PanelLeftOpen, Sparkles, UserRound } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import type { Ref } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface WorkspaceControls {
    name: string;
    aiPanelId: string;
    isAiPanelOpen: boolean;
    onToggleAiPanel: () => void;
    aiToggleRef: Ref<HTMLButtonElement>;
    templatesButtonRef: Ref<HTMLButtonElement>;
    onOpenTemplates: () => void;
    shareButtonRef: Ref<HTMLButtonElement>;
    onShare: () => void;
}

interface EditorNavbarProps {
    accountName: string;
    isSidebarOpen: boolean;
    sidebarId: string;
    onToggleSidebar: () => void;
    toggleButtonRef?: Ref<HTMLButtonElement>;
    workspace?: WorkspaceControls;
}

export function EditorNavbar({
    accountName,
    isSidebarOpen,
    sidebarId,
    onToggleSidebar,
    toggleButtonRef,
    workspace,
}: EditorNavbarProps) {
    const ToggleIcon = isSidebarOpen ? PanelLeftClose : PanelLeftOpen;

    return (
        <header className="grid h-14 shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-surface-border bg-surface px-3">
            <div>
                <Button
                    ref={toggleButtonRef}
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={isSidebarOpen ? 'Close projects sidebar' : 'Open projects sidebar'}
                    aria-controls={sidebarId}
                    aria-expanded={isSidebarOpen}
                    onClick={onToggleSidebar}
                >
                    <ToggleIcon className="size-5" aria-hidden="true" />
                </Button>
            </div>
            <div className="min-w-0">
                {workspace && (
                    <h1 className="truncate text-center text-sm font-medium" title={workspace.name}>{workspace.name}</h1>
                )}
            </div>
            <div className="flex min-w-0 items-center gap-1">
                {workspace && (
                    <>
                        <Button
                            ref={workspace.templatesButtonRef}
                            type="button"
                            variant="outline"
                            size="sm"
                            className="rounded-xl max-sm:size-8 max-sm:px-0"
                            aria-label="Starter templates"
                            aria-haspopup="dialog"
                            title="Starter templates"
                            onClick={workspace.onOpenTemplates}
                        >
                            <LayoutTemplate aria-hidden="true" />
                            <span className="max-sm:hidden">Starter templates</span>
                        </Button>
                        <Button
                            ref={workspace.aiToggleRef}
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={workspace.isAiPanelOpen ? 'Close AI panel' : 'Open AI panel'}
                            aria-controls={workspace.aiPanelId}
                            aria-expanded={workspace.isAiPanelOpen}
                            className="rounded-xl text-ai-text aria-expanded:bg-subtle"
                            onClick={workspace.onToggleAiPanel}
                        >
                            <Sparkles className="size-5" aria-hidden="true" />
                        </Button>
                        <Button ref={workspace.shareButtonRef} type="button" variant="outline" size="sm" className="rounded-xl" aria-haspopup="dialog" onClick={workspace.onShare}>
                            Share
                        </Button>
                    </>
                )}
                <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                        <Button
                            variant="ghost"
                            className={cn('max-w-[45vw] gap-1.5', workspace && 'max-sm:size-9 max-sm:px-0')}
                            aria-label={`Account menu for ${accountName}`}
                        >
                            <UserRound aria-hidden="true" />
                            <span className={cn('truncate', workspace && 'max-sm:hidden')}>{accountName}</span>
                            <ChevronDown className={workspace ? 'max-sm:hidden' : undefined} aria-hidden="true" />
                        </Button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Portal>
                        <DropdownMenu.Content align="end" sideOffset={6} className="z-50 grid min-w-40 rounded-xl border border-surface-border bg-elevated p-1 text-sm shadow-lg">
                            <DropdownMenu.Item asChild>
                                <Link href="/profile" className="rounded-lg px-3 py-2 outline-none data-highlighted:bg-subtle">Profile settings</Link>
                            </DropdownMenu.Item>
                            <DropdownMenu.Item onSelect={() => router.post('/logout')} className="cursor-pointer rounded-lg px-3 py-2 outline-none data-highlighted:bg-subtle">
                                Sign out
                            </DropdownMenu.Item>
                        </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                </DropdownMenu.Root>
            </div>
        </header>
    );
}
