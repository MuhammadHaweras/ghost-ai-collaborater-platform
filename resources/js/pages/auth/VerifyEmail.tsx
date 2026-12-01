import { Form, Link } from '@inertiajs/react';
import { useState } from 'react';
import { AuthLayout } from '@/components/auth/auth-layout';
import { Button } from '@/components/ui/button';

interface VerifyEmailProps {
    email: string;
    status: string | null;
    resendUrl: string;
}

export default function VerifyEmail({ email, status, resendUrl }: VerifyEmailProps) {
    const [error, setError] = useState('');

    return (
        <AuthLayout title="Verify your email">
            <p className="break-words text-sm text-copy-secondary">Verify {email} to open shared projects. Use the link from your inbox or request a new one.</p>
            {status === 'verification-link-sent' && !error && <p role="status" className="text-sm text-success">Verification link sent.</p>}
            {error && <p role="alert" className="text-sm text-error">{error}</p>}
            <Form action={resendUrl} method="post" onStart={() => setError('')} onHttpException={(response) => {
                setError(response.status === 429 ? 'Please wait before requesting another link.' : 'Could not send the link. Try again.');
                return false;
            }} onNetworkError={() => {
                setError('Could not send the link. Try again.');
                return false;
            }}>
                {({ processing }) => <Button disabled={processing}>Send verification link</Button>}
            </Form>
            <Link href="/editor" className="text-sm text-brand hover:underline">Back to editor</Link>
        </AuthLayout>
    );
}
