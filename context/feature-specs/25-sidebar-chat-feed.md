# 25. Shared AI Architect chat history

Replace the local preview chat in `EditorAiPanel` with a project-scoped conversation that survives reloads. This increment implements the shared history and message rendering. Feature 26 connects it to design runs. [Existing panel](20-ai-sidebar-shell.md) · [AI activity](24-ai-presence-state.md)

## Storage and access

- Use an Eloquent model and PostgreSQL table owned by the projects module. Each message has a stable ID, project ID, role, content, server timestamp, and an optional run link. Record the authenticated member as the author of user messages. Laravel creates assistant messages. Give each linked run at most one user message and one assistant message.
- Serve the conversation from `GET /projects/{project}/ai-chat/messages` under the existing web session and project policy. Return the newest page by default, with stable ordering and cursors for earlier and newer messages. Return the author display name, role, content, timestamp, and optional run ID.
- This increment lets the composer send a member message to `POST /projects/{project}/ai-chat/messages`. Reuse the project session and CSRF flow. Validate the content and deduplicate submissions by request ID. Keep the draft and show an inline error when submission fails. Feature 26 replaces this composer write path with the design-run endpoint.

## Delivery and rendering

- After a message is committed, send a distinct chat-change event on the existing Hocuspocus connection. Use it to refresh messages through the Laravel endpoint. Fetch again on reconnect or opening the panel, and deduplicate records by message ID. Keep chat history out of the Yjs graph and its autosave snapshots.
- Reuse the existing right-aligned member and left-aligned assistant bubbles, scrollable history, and composer. Show the sender and timestamp. Render content as text and confirm the assistant layout using a fixture. Keep the starter prompts available in the empty state. Drafts remain local to the active project.
- Validate the response at the client boundary. Keep the transcript separate from shared phases, status notices, and human cursor presence.

## Checks

- Verify authorized reads and sends, message ordering, pagination, input validation, role assignment, request deduplication, and project isolation in Laravel tests.
- Verify two sessions receive the same conversation, missed events recover on reconnect, project switching clears the previous view, and the history still loads after a service restart.
- Verify that adding a chat message does not schedule a design run or write a canvas snapshot. Run `npm run typecheck` and `npm run build`.
