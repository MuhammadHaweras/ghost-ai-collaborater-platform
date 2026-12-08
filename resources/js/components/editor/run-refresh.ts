export function createRunRefresh(signal: AbortSignal, read: () => Promise<void>) {
    let reading = false;
    let refreshAgain = false;

    return async (source: 'event' | 'poll' = 'event') => {
        if (signal.aborted) return;
        if (reading) {
            // A change during the request may be newer than its response.
            if (source === 'event') refreshAgain = true;
            return;
        }

        reading = true;
        try {
            do {
                refreshAgain = false;
                await read();
            } while (refreshAgain && !signal.aborted);
        } finally {
            reading = false;
        }
    };
}
