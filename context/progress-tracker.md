# Progress Tracker

Update this file whenever the current phase, active feature, or implementation state changes.

## Current Phase

- Editor workspace

## Current Goal

- Finish interactive verification for [Feature 18](feature-specs/18-starter-templates.md) and prepare canvas snapshot persistence.

## Completed

- Defined the project palette and shadcn color tokens in `resources/css/globals.css`. The Inertia root layout selects dark mode on the first render.
- Installed Button, Card, Dialog, Input, Tabs, Textarea, and ScrollArea with the shadcn CLI. Shared UI also has Lucide React and `@/lib/utils` for Tailwind class merging.
- Added the Inertia editor shell at `/editor` with a fixed-height navbar and a Projects sidebar that slides over the canvas region. The sidebar starts closed, shows empty states in My Projects and Shared, and reserves a New Project button for project creation.
- Added reusable editor dialog content with a title, description, optional body, and footer actions styled with the existing color tokens.
- Connected Inertia sign-in, registration, and password recovery pages to Fortify. Sign-in resumes the intended workspace URL, registration opens the editor, and sign-out returns to login.
- Protected the editor and profile settings with the web session guard. The editor account menu opens settings and submits sign-out. Settings support name, email, and password changes with separate validation feedback.
- Auth and profile fields use the theme's light primary text for entered and autofilled values. Each password field starts masked and has an independent show/hide button.

- Added Google and GitHub sign-in and registration through Socialite. Members can connect a matching provider account from profile settings. Linked accounts continue to work after an email change.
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
- Implemented Feature 18 with Microservices, CI/CD Pipeline, and Event-Driven System previews in the active workspace. The catalog enables imports after room sync and asks for confirmation before replacing a populated graph. Each import uses fresh IDs, applies one shared Yjs transaction, and fits the initiating client's viewport.

## In Progress

- Interactive browser checks are pending. The browser connection was unavailable and Windows Computer Use could not verify the Chrome window's URL.

## Next Up

- Check the starter gallery at desktop and narrow widths, keyboard focus, replacement cancellation, import while disconnected, and the initiating client's viewport fit.
- Check clipboard and focus behavior, node and edge gestures, and workspace layout in a browser when an isolated session is available.
- Persist canvas snapshots for recovery after a collaboration service restart.

## Open Questions

- None for the starter template increment.

## Architecture Decisions

- Inertia pages share UI primitives through `@/components/ui`. Backend feature routes and domain logic stay in their owning `internachi/modular` packages.

## Session Notes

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
- Feature 18 passed TypeScript checking, the production build, and all five collaboration tests. The collaboration tests verify fresh node and edge IDs, preserved graph data, one replacement projection per client, editing after import, and room isolation.
- Local collaboration uses `COLLABORATION_SECRET` in `.env` and `docker compose up --build collaboration`. `npm run collaboration` runs the service on the host when developing without Docker.
