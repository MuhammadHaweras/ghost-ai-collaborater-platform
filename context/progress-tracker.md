# Progress Tracker

Update this file whenever the current phase, active feature, or implementation state changes.

## Current Phase

- Markdown specification generation

## Current Goal

- Verify Markdown specification generation and publication in the target environment.

## Completed

- Defined the project palette and shadcn color tokens in `resources/css/globals.css`. The Inertia root layout selects dark mode on the first render.
- Installed Button, Card, Dialog, Input, Tabs, Textarea, and ScrollArea with the shadcn CLI. Shared UI also has Lucide React and `@/lib/utils` for Tailwind class merging.
- Added the Inertia editor shell at `/editor` with a fixed-height navbar and a Projects sidebar that slides over the canvas region. The sidebar starts closed, shows empty states in My Projects and Shared, and reserves a New Project button for project creation.
- Added reusable editor dialog content with a title, description, optional body, and footer actions styled with the existing color tokens.
- Connected Inertia sign-in, registration, and password recovery pages to Fortify. Sign-in resumes the intended workspace URL, registration opens the editor, and sign-out returns to login.
- Protected the editor and profile settings with the web session guard. The editor account menu opens settings and submits sign-out. Settings support name, email, and password changes with separate validation feedback.
- Auth and profile fields use the theme's light primary text for entered and autofilled values. Each password field starts masked and has an independent show/hide button.

- Added Google and GitHub sign-in and registration through Socialite. Members can connect a matching provider account from profile settings. Linked accounts continue to work after an email change.
- Added inline Google and GitHub SVG logos to the shared social buttons on sign-in, registration, and profile settings.
- Added profile success and error toasts and a hand cursor for clickable buttons. Profile settings saves email changes directly.
- Added the Feature 04 editor home and Create Project dialog. Both New Project buttons open the same form with a live slug preview.
- Added owner-only rename and delete actions to the Projects sidebar. Rename starts with the current name and supports Enter. Delete requires confirmation. On mobile, tapping the backdrop dismisses the sidebar.
- The Create Project and Rename Project name fields use the theme's light primary text for entered and autofilled values.
- Added the Feature 05 projects module with Eloquent models for project metadata and collaborator emails. The schema enforces project status and per-project email uniqueness, removes memberships on project deletion, and indexes owner and membership lookups.
- Added Feature 06's authenticated routes for listing, creating, renaming, and deleting projects. The project index sends the signed-in owner's project IDs and names to the Editor page. The project policy restricts renaming and deletion to the owner.
- Completed [Feature 07](feature-specs/07-wire-editor-home.md). Both editor home routes and project workspaces load persisted My Projects and Shared lists. Owners and collaborators whose email matches a membership can open a workspace by database ID. Rename and delete are owner-only.
- Both New Project buttons open the same Inertia dialog and take users to the saved workspace. The create dialog uses a name field, and the workspace URL uses the assigned ID. Rename and delete refresh the sidebar and return to the appropriate workspace or editor home. Invalid names keep the dialog open with server feedback beside the field.
- Completed [Feature 08](feature-specs/08-editor-workspace-shell.md). The project workspace shows the active project name, a full-viewport canvas placeholder, a disabled Share button, and a right-hand AI placeholder that opens over the canvas. Escape dismisses the AI panel and returns focus to its toggle.
- The Projects sidebar opens on the active project's My Projects or Shared tab and highlights its row. Forbidden and missing workspace requests show a shared recovery page with a Back to editor link, preserving HTTP 403 and 404 on direct loads and Inertia visits.
- Implemented the Feature 09 Share dialog and collaborator routes. Owners can grant and revoke access by email and copy the workspace URL. Collaborators can view the membership list. Feature tests cover role boundaries, invitation validation, and access revocation.
- Added signed Fortify email verification for collaborator access. Unverified members retain access to their own projects and can request a verification link through Profile settings or the workspace recovery page.
- Implemented Features 10–16 with React Flow workspaces, signed project room access, live cursors, and synchronized shapes, node labels, geometry, edge labels, and node colors.
- Implemented Feature 18 in the Create Project dialog. Blank canvas is the default. Users can preview Microservices, CI/CD Pipeline, or Event-Driven System before creating a project. The selected template initializes the new project's empty canvas after room sync using fresh IDs in one shared Yjs transaction.
- Added Undo and Redo next to the canvas zoom controls. Ctrl+Z undoes an edit, and Ctrl+Y or Ctrl+Shift+Z redoes it. Text fields keep their native editing shortcuts. Node label typing is grouped by editing session.
- Implemented Feature 20. The AI Workspace panel established the architecture chat and Specs tabs. Each project keeps its own panel state for the duration of the open workspace.
- Implemented Feature 21. Hocuspocus saves versioned Yjs snapshots through service-authenticated Laravel endpoints and restores them before first sync. The canvas reports pending, saved, and failed writes alongside the room connection indicator.

- Implemented Features 22 and 23. Members can start a deduplicated project design run. Redis and Horizon run the Gemini job, and Hocuspocus validates and applies it to the current room. The job completes after the applied revision is stored.
- Implemented Features 24–26. Workspace members see the same run activity and project chat. The composer uses the design-run endpoint to commit the prompt, and the worker commits one assistant summary on completion.
- Implemented [Feature 27](feature-specs/27-spec-generation-flow.md). A project-scoped Redis job generates Markdown from a durably acknowledged canvas revision and a bounded slice of persisted chat. The project shares spec run activity separately from design runs.
- Implemented [Feature 28](feature-specs/28-spec-persistence-download.md). Laravel publishes spec metadata and completes the run together after confirming the private Markdown write. Project members can page through published specs, preview them, and download them.
- Implemented [Feature 29](feature-specs/29-spec-ui-integration.md). The Specs tab uses canvas save state, the existing signed room connection, and the authorized Laravel routes for generation, status, preview, and download.
- Added a single-host production Compose stack with HTTPS, database migrations at startup, persistent PostgreSQL and Redis volumes, and private artifact storage shared by Laravel and Horizon. Hocuspocus uses an internal snapshot endpoint and receives browser WebSocket connections through Caddy.
- Added a portfolio deployment profile for Vercel Container Runtime, an on-demand Horizon daemon, and a Render Free collaboration service. Laravel and Horizon accept hosted PostgreSQL, Redis, and S3-compatible storage through the environment template.

## In Progress

- Verify the Vercel portfolio profile against a Hobby project, a Render WebSocket service, and hosted Postgres, Redis, and S3-compatible storage.
- Verify private spec and canvas artifact reads and writes against the target R2 bucket. The local environment has no bucket credentials.
- Verify blank and template-based project creation at desktop and narrow widths, including previews, cancellation, validation recovery, and initialization after reconnecting.
- Verify the Undo and Redo toolbar buttons and keyboard shortcuts, including focus in a canvas label field.

## Next Up

- Check workspace clipboard behavior, node and edge gestures, and layout when an isolated browser session is available.

## Open Questions

- None.

## Architecture Decisions

- Inertia pages share UI primitives through `@/components/ui`. Backend feature routes and domain logic stay in their owning `internachi/modular` packages.
- Design workers use Gemini 3.1 Flash-Lite by default and can select another Gemini model through `GOOGLE_AI_DESIGN_MODEL`. The separate `COLLABORATION_DESIGN_SECRET` authenticates internal design requests between Laravel and Hocuspocus.
- Canvas history is local to the open workspace and tracks the user's edits. Undo and redo synchronize the resulting graph changes through the shared room.
- The initial deployment uses one Hocuspocus writer per project. Laravel saves the full Yjs update under the stable private object key `canvas/{projectId}.json` and records it in `projects.canvas_json_path` on the first successful write.

## Session Notes

- Removed idle polling for design runs, spec runs, and AI chat. Queued and running jobs retain a four-second status fallback. Each run endpoint allows one pending read per workspace and rechecks after a room event received during that read. A production-bundle Chrome check with simulated API responses verified zero idle requests over 45 seconds, recovery of a completed design and its chat reply, and polling shutdown after both jobs ended. TypeScript and the production build passed.

- Built the Vercel web container and Render collaboration container locally. The Vercel profile served production JavaScript, generated HTTPS OAuth callbacks behind an HTTP listener, and rejected snapshot requests without credentials. The Render container answered its HTTP endpoint and upgraded a WebSocket on port 10000. The existing Compose startup path still migrated and served HTTPS. Live provider deployment and cross-service persistence remain to be verified.
- Built and ran the five-service production Compose stack locally on amd64. PostgreSQL migrations and Horizon startup passed. Caddy served the HTTPS login page and bundled JavaScript, rejected public access to the snapshot endpoint, and upgraded the collaboration WebSocket. Laravel and Horizon both had write access to the private volume. The image excluded local environment, SQLite, and Vite dev-server files. PHPUnit passed 121 tests and all 18 collaboration tests passed. Public DNS, production TLS, Arm64 runtime, and live integrations remain to be verified on the deployment host.
- Features 27–29 passed PHPUnit on SQLite (120 tests, 959 assertions), the projects-module suite on isolated PostgreSQL (96 tests, 702 assertions), all 18 collaboration tests, Pint, strict TypeScript checking, and the production build. The tests cover project access and CSRF, independent run slots, saved revision reads across reconnects, storage write and commit recovery, safe Markdown previews, and attachment responses. The S3 adapter request format passed against a simulated R2 endpoint.
- Separate desktop and 390px browser sessions with an owner and a verified collaborator exercised empty-canvas gating, shared run status and publication, chat availability while queued, safe preview rendering, the Markdown attachment, Escape focus return, reload recovery, and project isolation. The isolated browser stack used Hocuspocus, a database-backed test queue, and an SDK fake.
- Applied the spec migration on local PostgreSQL. Specs use the snapshot disk by default and accept a private disk override through `PROJECT_SPEC_DISK`. The Compose Horizon worker mounts the local private storage directory so Laravel and the worker can share artifacts when using the local disk.
- Verified a live spec run through Redis, Horizon, Hocuspocus, Gemini, and private local storage. The configured default model returned HTTP 503, so the local Specs worker uses Gemini 3.5 Flash-Lite through `GOOGLE_AI_SPEC_MODEL`. The retried run completed and Laravel could read the published Markdown. Exhausted overload retries now show a specific message. All 18 spec feature tests passed.
- Features 22–26 passed PHPUnit on SQLite (103 tests, 795 assertions), the projects-module suite on isolated PostgreSQL (79 tests, 538 assertions), Pint, strict TypeScript checking, the production build, and 17 collaboration tests. The collaboration suite verifies shared notifications, all-or-nothing edits, retry and restart recovery, and protected run markers. A synthetic prompt to Gemini returned a valid canvas plan through the Laravel SDK.
- Built the collaboration and Linux Horizon images and ran the stack with Redis, isolated PostgreSQL, and private local snapshot storage. In separate desktop and 390px Chrome sessions, an owner generated a design and a verified collaborator extended it after reloading the transcript. Both canvases and transcripts converged after persistence. Chrome also verified reduced motion, Shift+Enter, IME protection, Escape focus return, and chat isolation after switching projects. A live authenticated request without the CSRF token received HTTP 419.
- Applied the design-run and chat migration to the local PostgreSQL database and configured the separate local design-service secret. The Linux worker supplies phpredis, PCNTL, and POSIX.
- Repaired local design dispatch by enabling phpredis for native Windows PHP and starting Redis, Horizon, and the current collaboration service in Compose. The workspace uses port 1235 for both the browser room and Laravel's local design endpoint. Requeued the original failed run and verified one prompt, one assistant reply, and a saved graph with four nodes and three edges. The design tests now set their own collaboration URL and pass with a custom local port.

- Strict TypeScript checking, the production build, and both Inertia homepage tests passed. Chrome rendered all seven primitives with a light system preference and verified the dark page, card, dialog portal, and Tailwind class merging.
- Feature 02 passed strict TypeScript checking, the production build, Pint, and both Inertia homepage tests. Chrome verified that the sidebar leaves the canvas in place, that the tabs and dismissal work by keyboard, and that the slide respects reduced motion on a narrow viewport.
- A temporary Chrome fixture verified dialog title and description associations, footer actions, token-based styling, and backdrop blur.
- Feature 03 passed 14 PHPUnit feature tests (166 assertions), Pint, strict TypeScript checking, and the production build. Tests followed the generated reset link, submitted the new password, rejected token reuse, and signed in with the replacement password.
- Chrome checked sign-in and registration at 390px and 1440px. Using a temporary SQLite database, it registered an account, opened profile settings and signed out by keyboard, checked that password errors appeared on the submitted form, and confirmed the editor redirected to login after sign-out.
- The account updates passed the full PHPUnit suite (31 tests, 358 assertions), TypeScript, and the production build. Both configured OAuth redirects included state and the expected callback. Socialite fakes exercised provider callbacks and account linking.
- Chrome verified social buttons on both guest pages, the hand cursor, profile success and error toasts, the resend countdown, and an email change using a code captured from an isolated test mail transport. The two new tables were migrated on local PostgreSQL.
- Removed the email-change dialog, verification endpoints, and notification. The previously applied database migration remains in the migration history.
- Feature 04 passed strict TypeScript checking, the production build, standalone Oxlint on the changed frontend files, and the authenticated editor route test (17 assertions). Chrome verified both create entry points, live slug updates, keyboard rename, delete confirmation and cancellation, shared rows without actions, mobile backdrop dismissal, and mock data reset on reload.
- Feature 05 passed all five schema tests on PostgreSQL and SQLite. An isolated PostgreSQL database verified the indexes and constraints, rollback of both tables, and reapplication of the migration. The full PHPUnit suite passed (29 tests, 269 assertions), and Pint passed.
- Feature 06 passed the full PHPUnit suite on SQLite (58 tests, 394 assertions) and the projects module suite on isolated PostgreSQL (34 tests, 137 assertions). Pint passed.
- Feature 07 passed the full PHPUnit suite on SQLite (64 tests, 447 assertions), Pint, TypeScript checking, and the production build.
- Chrome verified both create entry points, protection against duplicate submission, validation feedback, keyboard rename, all delete destinations, and shared workspace navigation and reload.
- Feature 08 passed the full PHPUnit suite on SQLite (66 tests, 507 assertions), Pint, TypeScript checking, and the production build. The projects module tests confirm that direct and Inertia recovery responses omit project props and pending project-creation flash data.
- Chrome checks against the production bundle with fixture data verified the canvas bounds, AI keyboard controls and focus return, disabled Share button, owner and collaborator highlights, project dialogs, and recovery links at desktop and narrow widths.
- Feature 09 and Laravel room credential issuance passed the full PHPUnit suite (76 tests, 574 assertions), Pint, TypeScript checking, and the production build. Live HTTP checks with separate sessions verified CSRF rejection, workspace access after an invitation, and 403 recovery after removal.
- Features 09–16 passed PHPUnit (78 tests, 619 assertions), Pint, TypeScript checking, the production build, and three WebSocket integration tests. A live Laravel and Hocuspocus run verified signed email verification, room credential issuance, two-client synchronization, and access denial after revocation. Docker Compose configuration validated. The Docker daemon was unavailable for the image build.
- Feature 18 passed the project controller suite (37 tests, 238 assertions), TypeScript checking, the production build, and all five collaboration tests. The collaboration tests verify fresh node and edge IDs, preserved graph data, one initialization projection per client, editing after initialization, and room isolation.
- Canvas undo and redo passed TypeScript checking, the production build, and seven collaboration tests. Tests cover grouped label edits, separate move and resize steps, redo availability, remote edit preservation, and restoring a node with its connections.
- Features 20 and 21 passed PHPUnit (88 tests, 684 assertions), Pint, TypeScript checking, the production build, and 12 collaboration tests. The collaboration suite covers ordered autosave, debounce and maximum wait, retries after disconnect, graceful shutdown, restart recovery, and deletion history for reconnecting clients. Laravel tests verified the S3 request format with a simulated R2 endpoint.
- Desktop and narrow Chrome checks verified the AI Workspace overlay, focus return, reduced motion, keyboard tabs, starter prompts, draft and tab retention, chat scrolling, the composition guard, disabled spec actions, and composer placement in a simulated keyboard viewport. Switching projects reset the panel state, and the project picker omitted the AI toggle.
- Chrome, Laravel, and Hocuspocus verified starter template saves and canvas edits in an isolated SQLite database with private local storage. The browser recovered the canvas after a service restart and a missing-object retry. It also showed **Save failed** while the room stayed live and returned to **Saved** after storage recovered.
- Local collaboration uses `COLLABORATION_SECRET` and a separate `COLLABORATION_SNAPSHOT_SECRET` in `.env`. Run `npm run collaboration` on the host with `COLLABORATION_LARAVEL_URL`, or use `docker compose up --build collaboration` with `COLLABORATION_DOCKER_LARAVEL_URL` pointing to Laravel from the container. Configure the private R2 bucket with `AWS_ENDPOINT`, `AWS_BUCKET`, its credentials, and region `auto`. For local filesystem testing, set `COLLABORATION_SNAPSHOT_DISK=local` in Laravel.
