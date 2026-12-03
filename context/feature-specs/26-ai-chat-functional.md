# 26. Functional AI Architect chat

Connect the existing AI Workspace composer to the design-run API, Gemini worker, shared activity, and persistent project transcript. The Specs tab retains the example from Feature 20 until spec generation is implemented. [Design runs](22-design-agent-api.md) · [Design agent](23-design-agent-logic.md) · [AI activity](24-ai-presence-state.md) · [Chat history](25-sidebar-chat-feed.md)

## Submit and follow a run

- Submit through `POST /projects/{project}/design-runs` using the workspace URL supplied by Laravel. Send the prompt and its request ID in one request. Replace the message-only composer route from Feature 25 once this flow goes live.
- Laravel creates the run and its user message in the same database transaction. Dispatch the job and notify the room after commit. Replaying a request returns that run and message without creating duplicates. Clear the draft after accepting the submission and keep it if validation, connectivity, or a concurrent run prevents acceptance.
- Use the current-run endpoint and shared room signals for progress. Show a pending state while submitting, then use the project's queued or running state to disable the composer in both the submitter's and collaborators' tabs. Clear it on completion or failure. The editor should recover the current run and transcript on reload and reconnect.
- When the applied graph is durably saved, Laravel records the assistant summary in the transcript and marks the run completed. Make completion and message insertion safe to retry by run ID. Failed runs keep the accepted user message and show a safe run failure near the composer. Show request errors beside the draft.

## Workspace behavior

- Let the existing `ProjectCanvas` subscription render the generated node and edge changes. The sidebar uses the shared run and chat endpoints for state and the existing Hocuspocus connection for update signals.
- Preserve Feature 20's focus behavior, starter chips, auto-resizing composer, and Enter, Shift+Enter, and IME handling. Use the existing AI accent and surface tokens in `resources/css/globals.css`. Keep chat history, the status strip, and the Specs tab usable during a design run.
- Keep canvas **Live**, **Saving…**, **Saved**, and **Save failed** independent of the design-run indicators. On project switch, scope the new draft, history, and activity to the selected workspace.

## Checks

- Submit from a blank project, then submit a prompt that extends the design. Verify in two authorized sessions that each prompt appears once, status appears in both editors, canvas changes arrive through Yjs, and one assistant message appears after the save acknowledgement.
- Verify duplicate submissions, competing collaborators, refresh during a run, lost responses, failed generation, failed storage, and project changes. Check that the composer recovers and manual canvas editing remains usable.
- Run the relevant Laravel tests, `npm run test:collaboration`, `npm run typecheck`, and `npm run build`.
