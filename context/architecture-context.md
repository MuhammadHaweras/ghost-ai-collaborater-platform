# Architecture Context

## Stack

| Layer | Technology | Role |
| --- | --- | --- |
| Backend | Laravel 13 + `internachi/modular` | Modular monolith and HTTP endpoints |
| UI | React + Inertia + TypeScript | Workspace pages and shared components |
| Canvas | React Flow | Node and edge editing |
| Identity and access | Fortify, Eloquent, Laravel policies | Session authentication and project permissions |
| Collaboration | Yjs + Hocuspocus | Shared graph via WebSocket, cursors via Yjs Awareness |
| Jobs and monitoring | Laravel queues + Redis + Horizon | Durable jobs, retries, and queue monitoring |
| AI | Laravel AI SDK (`laravel/ai`) | Generate designs and Markdown specs |
| Data | PostgreSQL | Users, projects, memberships, runs, and spec metadata |
| Artifact storage | Cloudflare R2 | Canvas snapshots, Markdown files, and uploaded assets |
| Deployment | Docker Compose initially | Laravel, Horizon, Hocuspocus, PostgreSQL, and Redis |

## System Boundaries

- Laravel serves Inertia pages and owns authentication, authorization, persistence, and job dispatch.
- Feature modules live under `app-modules/` and are loaded through Composer and Laravel package discovery.
- Keep domain logic, routes, and tests with the owning module. Share behavior through explicit module interfaces.
- `resources/js/` contains the Inertia entry point, pages, and shared UI.
- Hocuspocus syncs Yjs documents. The browser uses React Flow to render and edit the graph.
- Horizon runs Laravel queue workers from the same application. AI jobs call the SDK server-side.

## Storage Model

- PostgreSQL stores project ownership, collaborator memberships, AI run status, and artifact metadata.
- Laravel’s S3-compatible filesystem disk writes artifacts to a private Cloudflare R2 bucket.
- Store canvas snapshots under `canvas/{projectId}.json`, specs under `specs/{projectId}/{specId}.md`, and uploads under project-scoped keys.
- Keep stable object keys in PostgreSQL. Authorize access before serving files or issuing temporary URLs.

## Auth and Collaboration Model

- Fortify handles password authentication. Socialite signs users into the same web session through Google and GitHub. Each external identity is keyed by provider and provider account ID. The application stores no provider access or refresh tokens.
- Fortify verifies email ownership with signed links. Profile settings save the new email directly and clear the previous email's verification status and reset tokens. Collaborator access resumes once the current address is verified.
- Each project belongs to one user through `projects.owner_id`. Collaborator membership is keyed by project and email, so an email can belong to more than one project. Deleting a project removes its memberships.
- Eloquent stores ownership and memberships. Policies control project reads, mutations, and artifact access. Owners retain access to their own projects while verifying their email. An email-matched collaborator must have verified their current account address.
- Laravel checks project access before issuing short-lived room credentials. Hocuspocus verifies credentials against the requested document.
- Each live room merges graph edits in memory. The single Hocuspocus writer debounces saves per room and serializes writes through Laravel's service-authenticated snapshot endpoints. It retries failed writes and keeps dirty rooms in memory until their pending changes are stored.
- Laravel stores a versioned envelope containing the full Yjs update at `canvas/{projectId}.json`. The first successful write records that key in PostgreSQL. Room loading restores the update before first sync, preserving deleted entries for reconnecting clients. A recorded snapshot that cannot be read blocks room loading so it can be retried safely.
- Hocuspocus reports save acknowledgements to the room. The editor waits for the latest pending sync and save before reporting that the canvas is saved.
- Yjs Awareness carries transient cursor and presence state.
- Each open workspace tracks its own canvas undo and redo history through Yjs. History records the client's graph edits, excludes starter initialization and updates from collaborators, and sends undo and redo as ordinary room updates.

## Starter System Designs

- The starter catalog contains static graphs stored in the frontend codebase and identified by template ID. Each graph uses the same node and edge schema as user-created diagrams.
- The Create Project dialog passes the selected template to the new workspace using the created project ID. A blank canvas is the default.
- After the room syncs, the editor generates fresh node and edge IDs and remaps edge endpoints. The canvas document initializes an empty graph in one Yjs transaction, and Hocuspocus synchronizes that update. React Flow fits the initial graph. [Starter canvas templates](feature-specs/18-starter-templates.md)

## AI Generation Model

### Design Generation

- Use the user prompt, project context, and current canvas state as input.
- Queue the job on Redis and use the Laravel AI SDK for structured output.
- Validate the generated nodes and edges before applying them to the shared Yjs document.

### Spec Generation

- Use the current canvas graph and project context as input to a queued Laravel AI SDK job.
- Write the generated Markdown to R2 and link its object key to the project in PostgreSQL.

## Invariants

1. Run long-lived AI work in retryable queues and make artifact writes safe to retry.
2. Keep metadata in PostgreSQL and large artifacts in R2.
3. Enforce project access across HTTP, WebSocket, and artifact requests.
4. Keep provider credentials on the server.
5. The canvas schema must remain consistent between user-created content and imported templates.
