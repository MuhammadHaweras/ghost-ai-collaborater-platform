import { Head, Link } from '@inertiajs/react';
import { LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ProjectWorkspaceErrorProps {
    status: 403 | 404;
    editorUrl: string;
    verificationUrl: string | null;
}

const messages = {
    403: {
        title: 'Project access denied',
        description: 'You don’t have permission to open this project.',
    },
    404: {
        title: 'Project not found',
        description: 'This project may have been deleted or the link may be incorrect.',
    },
};

export default function ProjectWorkspaceError({ status, editorUrl, verificationUrl }: ProjectWorkspaceErrorProps) {
    const { title, description } = messages[status];

    return (
        <main className="grid min-h-dvh place-items-center bg-base px-6 py-8 text-center text-copy-primary">
            <Head title={title} />
            <div className="flex max-w-md flex-col items-center gap-3">
                <div className="rounded-2xl border border-surface-border bg-surface p-3 text-copy-muted">
                    <LockKeyhole className="size-8" aria-hidden="true" />
                </div>
                <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
                <p className="text-sm text-copy-muted">{description}</p>
                {verificationUrl && <Link href={verificationUrl} className="text-sm text-brand hover:underline">Verify email for shared projects</Link>}
                <Button asChild className="mt-2">
                    <Link href={editorUrl}>Back to editor</Link>
                </Button>
            </div>
        </main>
    );
}
