# 18. Starter canvas templates

Let people choose a prebuilt system design when creating a project. The new workspace opens with editable nodes and edges once its shared canvas connects. [Project overview](../project-overview.md)

## Template library

- Define a `CanvasTemplate` interface and a `CANVAS_TEMPLATES` catalog in `resources/js/components/editor/starter-templates.ts`. Give each template a stable ID, a name, a short description, and a graph using the shared `CanvasGraph`, `CanvasNode`, and `CanvasEdge` types.
- Ship at least three diagrams. Start with Microservices, CI/CD Pipeline, and Event-Driven System. Use readable labels, supported shapes, palette keys, and flow-space positions and dimensions. Use the existing handle IDs where they make connections clearer.
- Use template-local node and edge IDs in the catalog. Every edge must refer to nodes in the same template. Treat catalog definitions as immutable so they can be previewed and imported repeatedly. [Canvas contract](10-base-canvas.md)

## Create Project dialog

- Add a **Starter template** selector to the existing Create Project dialog. Default to **Blank canvas**. Show the selected template’s description and diagram preview before the user creates the project.
- Render static previews from the catalog data in a fixed-size viewport with padding. Calculate the bounds from node positions and dimensions, then scale and center the graph. Draw simple lines between node centers and reuse the existing shape silhouettes and palette. [UI context](../ui-context.md)
- Keep the selection while correcting validation errors. Apply the selection only after project creation succeeds, scoped to the new project ID. Canceling the dialog discards the selection.

## Shared canvas initialization

- Materialize a fresh graph on each import. Generate new node and edge IDs, remap each edge’s endpoints, and preserve position, dimensions, label, shape, palette, and handle data.
- Wait until the new room syncs. Initialize its graph in a single Yjs transaction if the document is empty. Preserve existing content if another client has already populated the room. Hocuspocus shares the resulting graph with other clients.
- Fit the initiating client’s view to the imported graph after React Flow renders it. Treat viewport and selection as client-local state. Scope the shared transaction to nodes and edges. [Project rooms](11-yjs-hocuspocus-setup.md)

## Scope

Feature 18 covers a source-controlled catalog, previews during project creation, and initialization of the new live project room. Durable canvas recovery, template authoring, and saved user templates are separate features. [Architecture context](../architecture-context.md)

## Check when done

- Check selection and previews at desktop and narrow widths. Create a blank project and a project from a template. Check cancellation, validation errors, and connection recovery.
- With two clients in the same room, verify that both receive the initialized graph as a single update. Create two projects with the same template and verify fresh IDs, correct edge endpoints, and room isolation.
- Inspect labels, shapes, colors, and handles. Confirm that imported nodes and edges support the existing editing tools and that initialization preserves any graph already in the room.
- Run `npm run test:collaboration`, `npm run typecheck`, and `npm run build`.
