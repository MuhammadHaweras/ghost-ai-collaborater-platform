# Editor Workspace Shell

Extend the Inertia editor from [Feature 07](07-wire-editor-home.md) so an authorized user who opens an architecture project lands in its workspace. This feature covers layout, navigation, and access feedback for the project workflow. [Project overview](../project-overview.md)

## Route and project access

- Keep `GET /projects/{project}` (`projects.show`) as the workspace route. Bind the database-assigned project ID in the Laravel projects module and render the existing React `Editor` page with `activeProject`, `projects`, and `sharedProjects`. The active project supplies its ID and name.
- Use the existing Fortify web session and `ProjectPolicy::view` before rendering project data. The project owner or a collaborator whose membership email matches the signed-in user's email can open the workspace.
- Redirect guests to the named `login` route. Return HTTP `403` for a signed-in user who lacks access and HTTP `404` for a missing project.
- Use a shared, centered error layout for the two failure states, with a lock icon, a message appropriate to the status, and a **Back to editor** link to `/editor`. Show the recovery view on direct loads and Inertia visits, with no project data in either error response.

## Workspace layout

Render the full-viewport workspace when `activeProject` is present. Keep the project picker on `/editor` and `/projects`. Use the established dark theme, shared UI components, and overlay layout. [UI context](../ui-context.md)

- **Navbar.** Reuse `EditorNavbar` to show the active project's name alongside the Projects toggle and account menu. Add an AI panel toggle and a disabled **Share** button as a placeholder for collaborator management.
- **Projects panel.** Reuse `ProjectSidebar` as the left overlay. Highlight the active project in its **My Projects** or **Shared** tab and keep the existing navigation, create dialog, and owner-only rename and delete actions.
- **Canvas.** Give the central area the remaining viewport space below the navbar. Use the dark workspace background and a centered message indicating where the design canvas will appear.
- **AI panel.** Add a right-hand slide-over placeholder for prompt-based architecture generation. Start it closed and let the navbar toggle open and close it without resizing the canvas. Give the toggle an accessible label and expanded state. Support keyboard dismissal and return focus to the toggle.

## Scope

The shell prepares the workspace for later features. Those features cover React Flow editing, Yjs and Hocuspocus collaboration and presence, collaborator invitations, starter design import, queued Laravel AI SDK generation, and Markdown specification generation backed by private Cloudflare R2 storage. [Architecture context](../architecture-context.md)

## Check When Done

- An owner and a matching collaborator can open or reload the same workspace. The navbar shows its name and the correct sidebar tab highlights the active project. The project picker and Feature 07 dialog flows still work.
- A guest is redirected to login. An unrelated signed-in user sees the `403` recovery view, and a missing project shows the `404` recovery view. Both links return to the editor home.
- The canvas placeholder fills the available space. The AI panel opens and closes without resizing it, including by keyboard, and the **Share** button is disabled. Verify the layout at desktop and narrow viewport widths.
- `npm run typecheck`, `npm run build`, and the relevant projects module feature tests pass.
