export async function projectRequest(url: string, options: RequestInit = {}) {
    const headers = new Headers(options.headers);
    headers.set('Accept', 'application/json');

    if (options.body) {
        headers.set('Content-Type', 'application/json');
    }

    if (options.method && options.method !== 'GET') {
        const token = document.cookie.split('; ').find((cookie) => cookie.startsWith('XSRF-TOKEN='));
        if (token) {
            headers.set('X-XSRF-TOKEN', decodeURIComponent(token.slice('XSRF-TOKEN='.length)));
        }
    }

    return fetch(url, { ...options, headers, mode: 'same-origin', credentials: 'same-origin' });
}
