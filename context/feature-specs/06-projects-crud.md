# Project CRUD

Define the backend for listing, creating, renaming, and deleting projects in `app-modules/projects`. Use the existing Eloquent schema and Fortify web session. Connecting the React sidebar and dialogs to these routes is a later feature.

## Web routes

Register the following named routes in the projects module with Laravel's `web` and `auth` middleware. Bind `{project}` to the module's `Project` model by its existing primary key.

| Method | URI | Route name | Policy ability |
| --- | --- | --- | --- |
| GET | `/projects` | `projects.index` | `viewAny` |
| POST | `/projects` | `projects.store` | `create` |
| PATCH | `/projects/{project}` | `projects.update` | `update` |
| DELETE | `/projects/{project}` | `projects.destroy` | `delete` |

## Ownership and authorization

Use a Laravel `ProjectPolicy` for the module's `Project` model. Enforce the ability in the table on each request, before applying changes.

- `viewAny` and `create` allow signed-in users. Scope the index query to `projects.owner_id` equal to the signed-in user's ID. A collaborator membership alone does not include a project in this list.
- `update` and `delete` allow only the user whose ID matches the bound project's `owner_id`. A collaborator or any other non-owner receives `403 Forbidden` for either action.
- Fortify guests visiting these web routes are redirected to the named `login` route. For a signed-in user, a project ID that does not exist returns `404`.

## Request and response behavior

- **List.** Render the existing `Editor` Inertia page with a `projects` prop containing the owner's project IDs and names. Return an empty list when the user owns no projects.
- **Create.** Accept `name` as the only writable input. If omitted, use `Untitled Project`. Set `owner_id` from the session user, set `status` to `ProjectStatus::Draft`, and let the database assign the ID.
- **Rename.** Require `name` and update only that column. For both create and rename, trim a supplied name and validate it as a nonempty string of at most 255 characters.
- **Delete.** Delete the authorized project. The existing foreign key cascades deletion to its collaborator rows.
- Redirect successful mutations to `projects.index` so Inertia can reload the list. On validation failure, redirect back with a session error for `name` and leave the database unchanged.

## Check When Done

Cover the four named routes with PHPUnit feature tests in the projects module.

- A guest is redirected to login on each route. A signed-in user's index includes their own project and excludes projects owned by someone else, including projects shared with them.
- Creating with an explicit name or an omitted name persists the expected name and draft status. Supplying another user's `owner_id` cannot transfer ownership.
- An owner can rename and delete their project. Each successful mutation redirects to the index, and the next Inertia visit reflects the change.
- Both a collaborator and an unrelated user receive `403` when attempting to rename or delete an existing project. The project and its memberships survive each denied request.
- Invalid names produce a validation error without writing a change. A missing project returns `404` on rename and delete.
