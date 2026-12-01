# 09. Share a project

Enable the workspace navbar’s Share button. An owner grants access by adding an email address to the project. A signed-in user who verifies that email address can then open the existing workspace link or find the project under Shared. [Workspace shell](08-editor-workspace-shell.md)

## Dialog and membership

- Open the existing editor dialog pattern for the active project. Show membership emails, an empty state, and a way to close the dialog and return focus to Share. Where an email matches a local user, their display name can accompany the email. An email alone is sufficient to invite someone before registration.
- Owners can add an email, remove a membership, and copy the named `projects.show` URL. Show temporary “Copied!” feedback only after the clipboard write succeeds. Collaborators can view the list. Use a capability supplied by Laravel to decide which controls to show.
- Use named, session-authenticated web routes in the projects module to list, add, and remove collaborators. Authorize listing through `ProjectPolicy::view` and membership changes through an owner-only policy check. Resolve the membership through the requested project before removal.
- Validate the email using the same representation as account and policy lookups. Prevent adding the owner. Keep the existing unique constraint on project and email so repeated submissions cannot grant duplicate memberships. Show validation errors beside the input and refresh the list after successful changes.
- Sharing grants access through Fortify account verification. Existing owners retain access to their own projects while verifying their email. Copying a link grants no additional rights. The Share dialog sends no invitation email.

## Check when done

Exercise owner, collaborator, unrelated user, and guest requests in projects-module feature tests. Cover invalid and repeated invitations, the same email on two projects, and removal from just one. In the browser, invite a member, open the copied link under their account, remove them, then verify the project disappears from Shared and the link shows the workspace’s 403 recovery page. Run TypeScript checking and the production build.
