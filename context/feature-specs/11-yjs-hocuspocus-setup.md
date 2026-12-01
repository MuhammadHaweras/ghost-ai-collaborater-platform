# 11. Project rooms with Yjs and Hocuspocus

Connect the [base canvas](10-base-canvas.md) to one Yjs document per database-assigned project ID. Laravel owns access decisions, Hocuspocus serves the WebSocket connection, and React Flow renders the document. [Architecture context](../architecture-context.md)

## Room access and lifecycle

- Add a named POST route under the project’s authenticated web routes. Use the Fortify session, route model binding, CSRF protection, and `ProjectPolicy::view` before issuing a short-lived credential scoped to the member and requested project document. Email-matched collaborators must have a verified account address. Keep signing material on the server.
- Run Hocuspocus as a service in the Docker Compose setup. Verify the credential, expiry, and exact document name before admitting a connection. A copied workspace URL or credential for another room cannot authorize a join. Recheck membership when issuing fresh credentials on reconnect.
- Create the provider and document only for an active workspace. Expose connecting, synced, disconnected, and access-denied states. Disconnect the provider, remove observers, and clear presence when leaving or switching projects. A reconnect must not overwrite the room with an empty initial graph.

## Shared graph and presence

- Keep nodes and edges keyed by their stable IDs in the Yjs document. Project document changes into React Flow and apply graph edits through Yjs transactions. Update individual fields so concurrent changes to a node’s label, size, or color can coexist. Keep selection, viewport, drag previews, and form focus local.
- Use Yjs Awareness for member display name, stable cursor color derived from the local user ID, and cursor position in flow coordinates. Clear the cursor when it leaves the canvas. Awareness is transient. Reserve AI activity indicators for the later generation workflow.
- This unit covers live synchronization. Durable recovery after a service restart belongs to the snapshot increment. Laravel’s private R2 disk will own `canvas/{projectId}.json`, with the object key in PostgreSQL. Neither snapshot storage nor AI generation is a prerequisite for a two-client room test.

## Check when done

Test credential issuance for an owner, matching collaborator, guest, unrelated user, removed collaborator, and missing project. Test the WebSocket boundary with expired credentials and a valid credential presented for a different document. Connect two authorized clients, apply independent graph changes, and verify convergence and live cursors. Switch rooms and reconnect while the original room is live. Check graph isolation, cursor cleanup, and preservation of the existing graph. Run the relevant backend tests, TypeScript checking, and the production build.
