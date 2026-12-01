import { Copy, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import { EditorDialogContent } from '@/components/editor/editor-dialog-content';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { projectRequest } from '@/lib/project-request';

interface Collaborator {
    email: string;
    name: string | null;
    removeUrl: string | null;
}

interface Memberships {
    canManage: boolean;
    shareUrl: string | null;
    collaborators: Collaborator[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function isCollaborator(value: unknown): value is Collaborator {
    return isRecord(value) && typeof value.email === 'string'
        && (value.name === null || typeof value.name === 'string')
        && (value.removeUrl === null || typeof value.removeUrl === 'string');
}

function isMemberships(value: unknown): value is Memberships {
    return isRecord(value) && typeof value.canManage === 'boolean'
        && (value.shareUrl === null || typeof value.shareUrl === 'string')
        && Array.isArray(value.collaborators) && value.collaborators.every(isCollaborator);
}

interface ShareDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    projectName: string;
    collaboratorsUrl: string;
    triggerRef: RefObject<HTMLButtonElement | null>;
}

export function ShareDialog({ isOpen, onOpenChange, projectName, collaboratorsUrl, triggerRef }: ShareDialogProps) {
    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <EditorDialogContent
                title={`Share ${projectName}`}
                description="People listed here can open this workspace with their Ghost AI account."
                className="max-h-[calc(100dvh-2rem)] overflow-y-auto break-words"
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    triggerRef.current?.focus();
                }}
            >
                {isOpen && <ShareMemberships url={collaboratorsUrl} />}
            </EditorDialogContent>
        </Dialog>
    );
}

function ShareMemberships({ url }: { url: string }) {
    const emailId = useId();
    const [memberships, setMemberships] = useState<Memberships | null>(null);
    const [email, setEmail] = useState('');
    const [emailError, setEmailError] = useState('');
    const [error, setError] = useState('');
    const [copied, setCopied] = useState(false);
    const [pending, setPending] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const activeRequest = useRef<AbortController | null>(null);
    const shareUrl = memberships?.canManage ? memberships.shareUrl : null;

    useEffect(() => {
        if (!copied) return;

        const timer = setTimeout(() => setCopied(false), 1800);
        return () => clearTimeout(timer);
    }, [copied]);

    useEffect(() => {
        const request = new AbortController();
        activeRequest.current = request;

        void projectRequest(url, { signal: request.signal })
            .then(async (response) => {
                if (!response.ok) throw new Error();
                const result: unknown = await response.json();
                if (!isMemberships(result)) throw new Error();
                if (!request.signal.aborted) setMemberships(result);
            })
            .catch(() => {
                if (!request.signal.aborted) setError('Could not load project access.');
            })
            .finally(() => {
                if (activeRequest.current === request) activeRequest.current = null;
            });

        return () => {
            activeRequest.current?.abort();
            activeRequest.current = null;
        };
    }, [url, loadAttempt]);

    async function changeMembership(method: 'POST' | 'DELETE', endpoint: string) {
        if (activeRequest.current) return;

        const request = new AbortController();
        activeRequest.current = request;
        setPending(true);
        setError('');
        setEmailError('');

        try {
            const response = await projectRequest(endpoint, {
                method,
                body: method === 'POST' ? JSON.stringify({ email }) : undefined,
                signal: request.signal,
            });
            const result: unknown = await response.json();
            if (request.signal.aborted) return;

            if (response.status === 422 && isRecord(result) && isRecord(result.errors)) {
                const messages = result.errors.email;
                if (Array.isArray(messages) && typeof messages[0] === 'string') {
                    setEmailError(messages[0]);
                    return;
                }
            }

            if (!response.ok || !isMemberships(result)) throw new Error();
            setMemberships(result);
            if (method === 'POST') setEmail('');
        } catch {
            if (!request.signal.aborted) setError('Could not update project access.');
        } finally {
            if (activeRequest.current === request) {
                activeRequest.current = null;
                setPending(false);
            }
        }
    }

    function invite(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        void changeMembership('POST', url);
    }

    async function copyLink(url: string) {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setError('');
        } catch {
            setCopied(false);
            setError('Could not copy the workspace link.');
        }
    }

    return (
        <div className="grid min-w-0 gap-4" aria-busy={pending}>
            {!memberships && !error && <p role="status" className="text-sm text-copy-muted">Loading project access…</p>}
            {memberships?.canManage && (
                <form className="grid gap-2" noValidate onSubmit={invite}>
                    <label htmlFor={emailId} className="text-sm font-medium">Email address</label>
                    <div className="flex items-start gap-2">
                        <Input
                            id={emailId}
                            name="email"
                            type="email"
                            value={email}
                            required
                            readOnly={pending}
                            aria-invalid={Boolean(emailError)}
                            aria-describedby={emailError ? `${emailId}-error` : undefined}
                            className="text-copy-primary"
                            onChange={(event) => {
                                setEmail(event.target.value);
                                setEmailError('');
                            }}
                        />
                        <Button type="submit" disabled={pending}>Add</Button>
                    </div>
                    {emailError && <p id={`${emailId}-error`} role="alert" className="text-sm text-error">{emailError}</p>}
                </form>
            )}
            {memberships && (
                <div className="grid gap-2">
                    <h3 className="text-sm font-medium">Collaborators</h3>
                    {memberships.collaborators.length === 0 ? (
                        <p className="text-sm text-copy-muted">No collaborators yet.</p>
                    ) : (
                        <ul className="max-h-52 divide-y divide-surface-border overflow-y-auto rounded-xl border border-surface-border">
                            {memberships.collaborators.map(({ email, name, removeUrl }) => (
                                <li key={email} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                                    <div className="min-w-0 break-words">
                                        {name && <p className="font-medium">{name}</p>}
                                        <p className={name ? 'text-copy-muted' : undefined}>{email}</p>
                                    </div>
                                    {memberships.canManage && removeUrl && (
                                        <Button type="button" variant="ghost" size="icon-sm" disabled={pending} aria-label={`Remove ${email}`} onClick={() => void changeMembership('DELETE', removeUrl)}>
                                            <Trash2 aria-hidden="true" />
                                        </Button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}
            {error && <p role="alert" className="text-sm text-error">{error}</p>}
            <div className="flex flex-wrap items-center justify-end gap-2">
                {!memberships && error && (
                    <Button type="button" variant="outline" onClick={() => {
                        setError('');
                        setLoadAttempt((attempt) => attempt + 1);
                    }}>Retry</Button>
                )}
                {shareUrl && (
                    <Button type="button" variant="outline" onClick={() => void copyLink(shareUrl)}>
                        <Copy aria-hidden="true" />
                        <span aria-live="polite">{copied ? 'Copied!' : 'Copy link'}</span>
                    </Button>
                )}
                <DialogClose asChild><Button type="button" variant="outline">Done</Button></DialogClose>
            </div>
        </div>
    );
}
