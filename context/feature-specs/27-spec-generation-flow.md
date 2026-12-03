# 27. Markdown spec generation flow

Add a queued, project-scoped flow that turns the saved collaborative canvas into a Markdown technical specification. The AI Workspace already serves shared design runs and chat through Laravel, Redis, Horizon, Gemini, and Hocuspocus. Reuse that infrastructure for the new run type. [Project overview](../project-overview.md) · [Design run API](22-design-agent-api.md) · [Canvas autosave](21-canvas-autosave.md)

## Project routes

Add named JSON routes to the projects module's existing web session group. Use bound projects, `ProjectPolicy::view`, and CSRF protection on submission. Owners and verified collaborators can start and read runs for projects they can open.

| Method and path | Contract |
| --- | --- |
| `POST /projects/{project}/spec-runs` | Accept a client-generated `requestId` and return `202` with `{ run }` for a newly accepted run. |
| `GET /projects/{project}/spec-runs/current` | Return the most recent spec run, including a terminal run, or `{ run: null }`. |

- Deduplicate requests by project, requester, and request ID. A replay returns the existing run with `200`. A competing request returns `409` while a spec run is queued or running for the project. Enforce the active-run restriction in PostgreSQL under concurrent submissions. Spec and design runs each have their own restriction.
- Return the run ID, status, phase, lifecycle timestamps, a safe failure reason when present, and the spec ID once Feature 28 publishes it. Use private, non-cacheable responses and provide named route URLs through the Inertia workspace props.
- Keep the accepted inputs server-owned. Laravel resolves the project, requester, room, graph, and any chat context through the project's existing records and collaboration service.

## Worker and source canvas

- Persist a spec run in the projects module with Eloquent. Dispatch by run ID to the existing Redis `ai` queue after commit and process it with Horizon. Persist the phases for reading the saved canvas, generating Markdown, and saving the result. Follow the design job's handling of dispatch failures, retries, and worker timeouts so a terminal failure frees the project's spec run slot.
- Recheck the requester's project access before calling Gemini and before publishing the result. Derive the room name from the project. Extend the existing service-authenticated Hocuspocus graph read to support requesting a saved graph. Reuse the same projection and the normal snapshot-backed room load when nobody is connected.
- Capture the graph when the worker reads it. Hocuspocus confirms that the projected revision matches the last durably acknowledged room revision in the same read. If the room has unsaved changes, the job retries within its normal retry window. A failed restore or unconfirmed save surfaces a safe, actionable failure if retries are exhausted. An empty saved canvas fails with guidance to add a node. Edits after capture are eligible for a later spec run.
- Pass the saved nodes and edges, the project's name and description, and a bounded slice of the persisted project chat to the Laravel AI SDK. Use the configured Gemini provider. Treat chat as supplemental context and use the saved graph as the source of truth for the architecture. Generate usable plain Markdown and reject an empty result.
- Hand the Markdown to [Feature 28](28-spec-persistence-download.md) for persistence. In the integrated flow, completion means that the artifact is available. Signal committed spec run changes with a typed `spec-run-changed` stateless event on the existing signed room connection. The event tells clients to refresh the authorized run endpoint.

## Checks

- Cover owner and verified collaborator access, project isolation, CSRF, request validation, replay, competing submissions, dispatch failure, and worker failure recovery.
- Use SDK fakes to verify generation from the saved graph and that an empty graph, unavailable saved revision, or revoked access prevents a provider call. Verify that the job hands Markdown to the persistence boundary.
- Exercise saved-graph reads with connected collaborators and after a snapshot-backed restore. Verify that spec runs leave the shared graph and design chat intact. Run the projects-module and collaboration tests.
