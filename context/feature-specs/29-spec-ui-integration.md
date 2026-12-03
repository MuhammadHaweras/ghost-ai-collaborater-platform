# 29. Specs tab integration

Connect the existing AI Workspace **Specs** tab to the project spec run and artifact endpoints. Replace the example card with generation controls and real project specs. Keep the current sidebar layout, AI Architect chat, and saved-canvas indicators. [Spec generation flow](27-spec-generation-flow.md) · [Spec persistence and downloads](28-spec-persistence-download.md)

## Generate and follow a run

- Use the named Laravel URLs supplied in the Inertia workspace props and the existing project request helper for the session and CSRF flow. **Generate Spec** sends a request ID. Reuse that ID when retrying an uncertain response.
- Use the existing room sync and save state to enable generation when the canvas is live, has nodes, and is saved. Show a short explanation if it is empty, connecting, saving, or unable to save. The worker independently checks the saved revision.
- Show a pending state for the submission and disable generation while the project has a queued or running spec run. Announce shared spec phases accessibly and show safe failures with a retry path. Keep the spec run status separate from the design run and canvas statuses, so a spec run does not lock chat or canvas editing.
- Read the current spec run on entry and reconnect. Reuse the existing signed Hocuspocus connection for `spec-run-changed` and `specs-changed`, including while the panel is closed. Use the current-run endpoint as the authority and refresh periodically during an active run to recover missed signals.

## List, preview, and download

- Load a compact, scrollable list of published specs for the active project when the tab opens. Show the filename and localized creation time, with actions to preview and download. Support loading, empty, error, and earlier-result states. Refresh the list after publication and on reconnect.
- Open the preview in the existing shadcn/ui Dialog and fetch Markdown through the authorized Laravel preview URL. Render Markdown with raw HTML disabled and safe link handling. Keep the preview content scoped to the open dialog and show recoverable loading and error states.
- Provide the download link in the list and the dialog. Use the authorized attachment URL and let the browser handle the file download.
- Use the project's existing shadcn/ui components and theme tokens from `resources/css/globals.css`. Keep the dialog usable at narrow widths. Escape closes the dialog first and returns focus to the spec's preview trigger.
- Validate API responses at the client boundary. Scope the spec state to the current workspace and discard stale responses when switching projects or closing a preview.

## Checks

- In two authorized sessions, generate from a saved graph and see the shared run phases and the published file. Verify that reload, reconnect, and project switches recover the right state, and that the existing chat and canvas remain usable.
- Verify the empty canvas, submission failure, save failure, loading and retry states, keyboard and narrow-width use, safe Markdown rendering, and preview and download from the same published spec.
- Run the relevant Laravel and collaboration tests, `npm run typecheck`, and `npm run build` during implementation.
