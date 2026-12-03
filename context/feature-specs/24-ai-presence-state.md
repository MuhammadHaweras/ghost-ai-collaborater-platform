# 24. Shared AI activity

Show queued and running design work to everyone in an authorized project workspace. This increment uses persisted design runs and the existing signed Hocuspocus connection. Human cursors and presence already use Yjs Awareness. [Design run API](22-design-agent-api.md) · [Canvas persistence](21-canvas-autosave.md)

## Room delivery

- Use the current-run endpoint from Feature 22 for the initial state, refreshes, and reconnects. Laravel's run record is authoritative. A browser that joins during generation should see the latest phase without needing an earlier event.
- When a committed run changes, have the Laravel service notify the project's Hocuspocus room. Send a validated, typed stateless event through the existing connection used by `useProjectRoom`. The event signals that the client should refresh the authorized current-run endpoint. Keep prompts, replies, provider errors, and credentials out of the event.
- Expose the room signals to the workspace and `EditorAiPanel` through the existing room lifecycle. Keep the same connection when the panel is closed. Refresh the current run on reconnect and periodically during an active run as a fallback for missed notifications. Discard stale results from previous projects. Keep the existing canvas save protocol independent.
- Treat AI activity as a project run. Leave player-supplied awareness fields for human presence. Design and later spec jobs can use the same activity pattern with an explicit run type.

## Workspace display

- Show a compact AI activity indicator in the workspace while a run is queued or running. In the AI Architect tab, show the latest phase near the composer and announce phase changes accessibly. A viewer can still use the canvas, read chat, and open the Specs tab.
- Disable the design composer and show a spinner on the send button during an active run. A terminal state clears that shared busy state. Display a safe failure message separately from the canvas's connection and save statuses.
- Drive activity from the run record before any local submission state. This keeps the UI consistent when someone else starts a run or closes their browser.

## Checks

- Use fixture run transitions in two authorized sessions. Verify join during a run, reconnect, terminal failure, project switching, and no activity leaking between projects.
- Check keyboard use, narrow widths, reduced motion, and independent canvas save and connection statuses. Run the collaboration tests, `npm run typecheck`, and `npm run build`.
