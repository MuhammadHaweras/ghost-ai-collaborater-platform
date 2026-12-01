# 13. Node shapes and drag preview

Give the nodes created by the [shape panel](12-shape-panel.md) their actual silhouettes. Read shape, dimensions, label, and palette choice from the shared node contract. [Canvas UI conventions](../ui-context.md)

## Rendering

- Draw rectangles, pills, and circles with CSS. Use scalable inline SVG for diamonds, hexagons, and cylinders. Fit each silhouette to the node dimensions, keep labels centered, and apply the palette’s paired fill and text colors consistently to CSS and SVG nodes.
- Use a subtle outline at rest and a brighter outline for the local selection. Selection affects presentation only.
- When a shape leaves the toolbar in a drag, show a cursor-following ghost with the same silhouette and default dimensions used on drop. Keep the preview local and clear it on drop, cancellation, or workspace exit. The existing drop handler remains the sole creator of the shared node.

## Check when done

Drag and drop all six shapes. Compare each ghost with the created silhouette, inspect shapes at several zoom levels, and verify that a second client sees each committed node exactly once. Cancelling removes the ghost and creates no node. Run TypeScript checking and the production build.
