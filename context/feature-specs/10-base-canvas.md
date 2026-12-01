# 10. Base React Flow canvas

Replace the placeholder below the navbar when the Inertia Editor receives an active project. This unit can ship directly after the workspace shell, independently of the Share dialog. [Workspace shell](08-editor-workspace-shell.md)

## Canvas and graph contract

- Mount React Flow inside the available canvas region. Support pan, zoom, initial fit-to-view, loose connections, a minimap, and the dotted background on the dark base surface. Keep the Projects and AI panels as overlays. The project pickers on `/editor` and `/projects` keep their existing behavior.
- Define the shared TypeScript graph contract in `resources/js/types/canvas.ts`. A `canvasNode` has a stable string ID, flow-space position, dimensions, and data containing its label, shape, and color. Define the six `NODE_SHAPES` and eight `NODE_COLORS` from the [UI context](../ui-context.md). Store the palette choice once and derive the matching text color.
- A `canvasEdge` has a stable string ID, source and target node IDs, source and target handle IDs when specified, and an optional label in its data. Future starter imports, AI-generated graphs, and snapshots must use the same graph fields. Keep viewport, hover, and selection local to each editor.
- Start new projects with empty node and edge collections. Use a controlled React Flow view keyed to the active project. This unit establishes rendering and change handling. [Room synchronization](11-yjs-hocuspocus-setup.md) supplies shared graph state before the shape tools ship.

## Check when done

Open a saved project at desktop and narrow widths, pan and zoom, and open both workspace panels. The canvas retains its bounds. Switch projects and verify the previous viewport and graph do not carry over. Check that the picker still renders on both home routes. Run `npm run typecheck` and `npm run build`.
