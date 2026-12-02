# 21. Canvas autosave and recovery

Persist each project's shared canvas so it can be recovered after the Hocuspocus service restarts. Today the room hooks keep Yjs state in a process-local map. React Flow renders the room through `useProjectRoom` and `CanvasDocument`. [Project overview](../project-overview.md) · [Project rooms](11-yjs-hocuspocus-setup.md)

## Storage and access

- Reuse the nullable `projects.canvas_json_path` field. Store the stable object key `canvas/{projectId}.json` there and keep the snapshot in a private Cloudflare R2 bucket through Laravel's S3-compatible filesystem. Set the key after the first successful write. The Laravel disk configuration already has an S3 endpoint setting. The R2 configuration and Flysystem S3 adapter are implementation prerequisites. [Architecture context](../architecture-context.md)
- Store a versioned JSON envelope containing a base64-encoded Yjs state update for the shared nodes and edges. Preserve graph fields, stable IDs, and the merge metadata for reconnecting clients, including recorded deletions. Cursor presence, selection, viewport, and undo stacks stay transient. [Canvas contract](10-base-canvas.md)
- Add internal snapshot read and write endpoints in the Laravel projects module for the Hocuspocus service. Authenticate the service with server-side configuration, validate the project ID and snapshot envelope, and derive the object key from the bound project. Keep the endpoints private to service calls. Continue to authorize owners and verified collaborators through `ProjectPolicy::view` and project-scoped room credentials.

## Autosave from the shared room

- Use the store hook in `app-modules/projects/collaboration/server.mjs` to debounce writes per project, with a maximum wait during continuous edits. Persist the server's merged room state. Starter templates, undo and redo, and deleting the last item all produce normal autosave updates. Presence and viewport changes leave the snapshot unchanged.
- Keep one active writer per project in the initial single-service deployment. Serialize writes for each room and keep it dirty when an edit arrives during a write. Apply acknowledgements and retries in revision order so the most recent saved state wins.
- Mark a revision as saved once Laravel confirms both object storage and its project metadata. On temporary failure, retain dirty state in memory, report the failure, and retry with bounded backoff. Flush pending changes before room eviction and on graceful shutdown. Recovery after an abrupt stop resumes from the last successful snapshot.

## Restore and save status

- Restore the snapshot in the room load hook before clients complete their first sync. Reconnects to a live room continue from its in-memory state. Apply restored Yjs data on the server so both fresh and reconnecting clients merge against the same document history.
- A project with no snapshot key opens an empty room. A missing object for a recorded key, an invalid snapshot, or a storage read failure surfaces a retryable load error. This protects the previous save from an empty replacement. Keep the existing starter template initialization scoped to a newly created project after its room syncs. [Starter templates](18-starter-templates.md)
- Show **Saving…**, **Saved**, or **Save failed** beside the existing connection status in `ProjectCanvas`. Derive save status from room-scoped server updates, including the current state on join and reconnect. Show **Saved** only once the latest observed edit has been durably acknowledged. Keep pending sync and storage failure distinguishable from the connection state.

## Scope

This increment covers automatic snapshots and restart recovery for the existing collaboration service. Document version history, manual restore, and AI generation belong to later features.

## Check when done

- Use Laravel feature tests and a fake filesystem to verify service authentication, project isolation, object key handling, successful saves, and missing or failed storage responses. Verify the configured private disk against R2 in the target environment.
- Use two authorized clients to verify merged edits, debouncing, ordered writes, save status, retries, and flush on idle unload or graceful shutdown. Confirm that cursor movement alone leaves storage untouched.
- Restart the service and reopen with both a fresh client and a reconnecting client. Verify node and edge data, deletes, restored empty canvases, project isolation, and the starter template flow. Exercise a failed restore and confirm that the saved snapshot is preserved.
- Run the relevant Laravel projects-module tests, `npm run test:collaboration`, `npm run typecheck`, and `npm run build`.
