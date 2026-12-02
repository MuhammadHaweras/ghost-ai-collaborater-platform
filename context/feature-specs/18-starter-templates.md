# 18. Starter canvas templates

Let project members start with a prebuilt system design from the active editor workspace. Importing a template replaces the shared graph and gives members ordinary canvas nodes and edges they can edit together. [Project overview](../project-overview.md)

## Template library

- Define a `CanvasTemplate` interface and a `CANVAS_TEMPLATES` catalog in `resources/js/components/editor/starter-templates.ts`. Give each template a stable ID, a name, a short description, and a graph using the shared `CanvasGraph`, `CanvasNode`, and `CanvasEdge` types.
- Ship at least three diagrams. Start with Microservices, CI/CD Pipeline, and Event-Driven System. Use readable labels, supported shapes, palette keys, and flow-space positions and dimensions. Use the existing handle IDs where they make connections clearer.
- Use template-local node and edge IDs in the catalog. Every edge must refer to nodes in the same template. Treat catalog definitions as immutable so they can be previewed and imported repeatedly. [Canvas contract](10-base-canvas.md)

## Workspace dialog

- Add a **Starter templates** action to the active project’s `EditorNavbar`. Open a scrollable grid of cards using the existing editor dialog and dark theme. Each card shows the template name, description, diagram preview, and import action. Return focus to the navbar action when the dialog closes.
- Render static previews from the catalog data in a fixed-size viewport with padding. Calculate the bounds from node positions and dimensions, then scale and center the graph. Draw simple lines between node centers and reuse the existing shape silhouettes and palette. [UI context](../ui-context.md)
- Allow browsing while the room connects. Enable import only when the active room is synced and canvas editing is enabled. Explain the disabled state using the current connection status.
- Import directly into an empty graph. If the shared graph has content, confirm that importing will replace it for everyone in the project. Recheck the active project and room state at commit time. Cancel returns to the catalog. Close the dialog after a successful import.

## Shared canvas replacement

- Materialize a fresh graph on each import. Generate new node and edge IDs, remap each edge’s endpoints, and preserve position, dimensions, label, shape, palette, and handle data.
- Add a graph replacement operation to the existing `CanvasDocument` and invoke it through the active `ProjectCanvas`. In a single Yjs transaction, remove the room’s existing nodes and edges and write the imported graph. React Flow renders the document’s next projection. Other clients receive the same replacement through Hocuspocus.
- Replace the graph present in the importing client’s synced document at commit time. Concurrent edits follow the room’s existing Yjs merge behavior.
- Fit the initiating client’s view to the imported graph after React Flow renders it. Treat viewport and selection as client-local state. Scope the shared transaction to nodes and edges. [Project rooms](11-yjs-hocuspocus-setup.md)

## Scope

Feature 18 covers a source-controlled catalog, workspace previews, and imports into the current live project room. Durable canvas recovery, template authoring, and saved user templates are separate features. [Architecture context](../architecture-context.md)

## Check when done

- Check the gallery at desktop and narrow widths, including keyboard navigation, preview bounds, and focus return. Verify the template action is scoped to an active workspace.
- Import into an empty project. In a populated project, cancel the replacement and verify the existing graph is intact, then confirm the import and verify that the old nodes and edges are removed.
- With two clients in the same room, verify both receive the replacement as a single graph update and only the importing client fits its view. Reimport the same template and verify fresh IDs, correct edge endpoints, and room isolation.
- Inspect imported labels, shapes, colors, and handles on the canvas. Confirm that imported nodes and edges support the existing editing tools. Check that an unsynced room blocks import.
- Run `npm run test:collaboration`, `npm run typecheck`, and `npm run build`.
