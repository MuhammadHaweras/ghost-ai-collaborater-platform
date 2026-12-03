# 22. Design run API and queue

Add the Laravel entry point for design runs. The editor currently has a local AI Workspace preview, and projects already use Fortify sessions and project-scoped room credentials. This feature establishes the run lifecycle and checks it with a job that exercises the queue without calling an AI provider. [AI sidebar shell](20-ai-sidebar-shell.md)

## Project routes

Add named JSON routes to the existing projects module web route group. Use Fortify sessions, CSRF protection for submissions, bound projects, and `ProjectPolicy::view`. Project owners and verified collaborators can start and view their project's runs, matching canvas access.

| Method and path | Contract |
| --- | --- |
| `POST /projects/{project}/design-runs` | Accept `{ prompt, requestId }` and return `202` with `{ run }` for a newly accepted run. |
| `GET /projects/{project}/design-runs/current` | Return `{ run }` with the most recent run, including a terminal run, or `{ run: null }` for a project with no runs. |

- Trim and validate the prompt and require a client-generated request ID that can be reused after an uncertain response. Derive the requester and the room name `project:{id}` on the server.
- Replaying the same request for the same project and requester returns the existing run. Reply `409` if the request ID is reused with different input or a different submission arrives while a run is active. Return validation errors through the same JSON and CSRF conventions used by project requests.
- Return the run ID, status, current phase, relevant timestamps, and a safe failure reason when applicable. Set private, non-cacheable response headers. Workspace props supply named route URLs to the client. The existing signed credential is used for the Hocuspocus room.

## Run lifecycle

- Store design runs in PostgreSQL through an Eloquent model and a projects-module migration. Record the run ID, project ID, requesting user ID, request ID, prompt, status, phase, timestamps, and a safe failure code. Add project lookup and request deduplication constraints. Enforce one queued or running design run per project even under simultaneous submissions.
- Dispatch a Laravel job on the Redis AI queue after the run is committed. Pass the run ID to the worker so it can reload the project and run. The initial job exercises the `queued`, `running`, `completed`, and `failed` states.
- Release the project's active-run restriction when a run reaches a terminal state. Handle dispatch failures, exhausted retries, and worker timeouts so the workspace can accept another run. Keep repeated job delivery safe.
- The repository has a Redis queue configuration, defaults to the database queue in `.env.example`, and has yet to wire Redis and Horizon into Compose. Set up the AI queue and its worker as part of this feature. Run Horizon in a Linux environment that supplies its PCNTL and POSIX extensions. [Horizon documentation](https://laravel.com/docs/13.x/horizon) · [Horizon platform requirements](https://github.com/laravel/horizon/blob/5.x/composer.json)

## Scope and checks

Design generation, room mutation, and chat integration follow in later increments.

- Verify owner and verified collaborator access, rejection of unrelated or unverified collaborators, CSRF and input validation, and project isolation.
- Verify concurrent submissions, request replay, run lookup after reload, dispatch failure, and worker failure recovery.
- Run the projects-module tests and smoke-test the stub job on Redis with the configured worker.
