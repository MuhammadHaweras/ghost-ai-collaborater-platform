# Wire the Editor Home to Projects

Connect the React editor sidebar and dialogs to the Laravel web routes from [Feature 06](06-projects-crud.md). A signed-in user can create or select a project and open its workspace, as described in the [project overview](../project-overview.md).

## Inertia pages and access

- Keep `/editor` as the authenticated editor entry point and serve the same `Editor` page and props as `projects.index` (`GET /projects`). Load both lists in Laravel for the initial visit and subsequent Inertia visits.
- Populate **My Projects** from the existing `projects` prop, scoped to the signed-in owner. Populate **Shared** from a `sharedProjects` prop built from memberships matching the signed-in user's email, excluding their owned projects. Each list contains project IDs and names. Show the existing empty state when a list is empty.
- Add `projects.show` (`GET /projects/{project}`) in the projects module. Bind the database-assigned project ID and use `ProjectPolicy::view` to allow the owner or a matching collaborator. Redirect guests to sign-in, return `403` for signed-in users without access, and return `404` for a missing project.
- Render the `Editor` with the active project's ID and name and the same sidebar lists on `projects.show`. Link rows in both tabs to this route and show rename and delete actions only in **My Projects**. This feature opens the project in the editor shell. React Flow, Yjs, and Hocuspocus integration follow in later features.

## Project dialogs

Reuse the existing dialog components and `useProjectDialogs` hook for dialog state and Inertia form submissions. Use the server props as the source of truth for the sidebar. Disable repeat submissions while a request is pending and close the dialog after success. Keep the name dialog open on validation failure and show the server's `name` error beside the input.

| Action | Web route | Behavior |
| --- | --- | --- |
| Create | `POST /projects` (`projects.store`) | Both **New Project** buttons open the same dialog with a project name input. Submit `name`. Flash the database-assigned ID as `createdProjectId` on the redirect to `projects.index`, then open that project through `projects.show`. |
| Rename | `PATCH /projects/{project}` (`projects.update`) | Prefill the current name, support Enter to submit, and send `name`. Show the updated name from the server after the redirect. If the dialog was opened in a workspace, return to that workspace. |
| Delete | `DELETE /projects/{project}` (`projects.destroy`) | Show a destructive confirmation with the project's name. After success, show the editor home if the deleted project was active or the action started on the home page. If a different workspace was open, return to it and show the refreshed sidebar. |

Keep the Feature 06 redirects to `projects.index`. Use the active project ID from the current page to decide whether to reopen a workspace after rename or delete.

## Check When Done

- Opening `/editor` and reloading show persisted projects in the correct tabs. Unrelated projects never appear, and shared projects offer an open action only.
- Both create entry points open the persisted project after submission. Its URL uses the database ID and can be reloaded or opened directly by an authorized user.
- An owner and a collaborator can open the same workspace. Verify the sign-in redirect, `403` for an unrelated user, and `404` for a missing project in the projects module's feature tests.
- Rename refreshes the sidebar and active project name. Delete removes the row and takes the user to the expected page whether the deleted project was active or another workspace was open.
- Invalid names leave the dialog open with field feedback and leave persisted data unchanged.
- `npm run typecheck`, `npm run build`, and the relevant PHPUnit feature tests pass.
