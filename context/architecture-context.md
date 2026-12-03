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
| AI | Laravel AI SDK (`laravel/ai`) with Google Gemini | Generate designs and Markdown specs |
| Data | PostgreSQL | Users, projects, memberships, AI runs, chat messages, and spec metadata |
| Artifact storage | Cloudflare R2 | Canvas snapshots, Markdown files, and uploaded assets |
| Deployment | Docker Compose on one Linux host | FrankenPHP serves Laravel and HTTPS alongside Horizon, Hocuspocus, PostgreSQL, and Redis |

## System Boundaries

- Laravel serves Inertia pages and owns authentication, authorization, persistence, and job dispatch.
- Feature modules live under `app-modules/` and are loaded through Composer and Laravel package discovery.
- Keep domain logic, routes, and tests with the owning module. Share behavior through explicit module interfaces.
- `resources/js/` contains the Inertia entry point, pages, and shared UI.
- Hocuspocus syncs Yjs documents. The browser uses React Flow to render and edit the graph.
- Horizon runs Laravel queue workers from the same application. AI jobs call the SDK server-side.

## Storage Model

- PostgreSQL stores project ownership and collaborator memberships. The AI increment adds design runs and project chat messages. PostgreSQL also holds artifact metadata.
- Laravel’s S3-compatible filesystem disk writes artifacts to a private Cloudflare R2 bucket. A single-host demo can use a named private Docker volume shared by Laravel and Horizon.
- The production Compose stack publishes only HTTP and HTTPS. Caddy proxies the browser WebSocket route to Hocuspocus. Snapshot requests travel to Laravel through an internal HTTP listener, and design requests reach Hocuspocus over the Compose network.
- The Vercel portfolio profile serves Laravel behind Vercel HTTPS and migrates the database separately. Render runs one Hocuspocus instance. Snapshot and design requests use HTTPS and the existing service credentials across the two hosts. Vercel runs Horizon on demand, and Laravel and Horizon share hosted PostgreSQL, Redis, and a private S3-compatible bucket.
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

- Queue design runs on Redis and monitor them with Horizon. Compose runs Redis and a Linux Horizon worker with PHP PCNTL, POSIX, and phpredis. The worker uses the same application and PostgreSQL database as the web process. The Laravel AI SDK uses its Gemini provider with `GOOGLE_AI_API_KEY` mapped in `config/ai.php`. Laravel and its queue workers hold the credential.
- Generate structured operations from the prompt, project context, and live canvas. Hocuspocus exposes the room graph and validated operation endpoints over service-authenticated HTTP using `COLLABORATION_DESIGN_SECRET`. It checks the affected fields against the latest document, records the run marker with the graph update, and rejects client changes to run markers. Canvas autosave persists the applied revision before Laravel completes the run.
- A project accepts one queued or running design run at a time. A run and its user message commit together. The worker stores its validated plan before requesting a room mutation and completes the run with one assistant message after the room confirms its snapshot.
- The project transcript and run state live in PostgreSQL. Room-scoped stateless events on the existing Hocuspocus connection tell browser clients when to refresh the authorized Laravel endpoints. Yjs Awareness continues to carry human cursor state. [Design run API](feature-specs/22-design-agent-api.md) · [Functional AI chat](feature-specs/26-ai-chat-functional.md)

### Spec Generation

- Spec generation uses the configured Gemini provider and accepts a model override through `GOOGLE_AI_SPEC_MODEL`. It uses Gemini's configured default model when the override is unset.

- Use a separate project-scoped spec run on the existing Redis AI queue. Hocuspocus supplies the graph only when its current revision matches the last durable snapshot acknowledgement. The worker stages its captured input in private storage so retries use the same graph and bounded chat context.
- Reserve the artifact ID on the run. A retry can verify the Markdown already written at its private object key. PostgreSQL publishes artifact metadata and completes the run in one transaction.
- Laravel authorizes all list, preview, and download requests. The signed room connection carries spec run and publication signals so clients can refresh the authorized endpoints.

## Invariants

1. Run long-lived AI work in retryable queues and make artifact writes safe to retry.
2. Keep metadata in PostgreSQL and large artifacts in R2.
3. Enforce project access across HTTP, WebSocket, and artifact requests.
4. Keep provider credentials on the server.
5. The canvas schema must remain consistent between user-created content and imported templates.
