# 16. Node color toolbar

Let a member change a selected node’s fill and label color together. Use the eight `NODE_COLORS` pairs defined for the [base canvas](10-base-canvas.md) and specified in the [UI palette](../ui-context.md). The neutral pair is the default.

## Palette interaction

- Anchor a floating toolbar just above the selected node. Show one accessible button per predefined color pair. Give each swatch a color name, a visible focus indicator, and a pressed state for the active pair. On hover, use a subtle glow in the paired text color.
- On activation, change only the node’s palette choice in Yjs. The shared renderer derives the fill and text colors together for all six shapes, including SVG silhouettes and inline label editing.
- Keep toolbar visibility tied to local selection. Swatch clicks and keyboard interaction must not start a drag, pan the canvas, or open the label editor. Use the existing room connection for the update.

## Check when done

Select CSS and SVG nodes, use pointer and keyboard to choose swatches, and deselect to hide the toolbar. Check every pair against the UI palette. With a second client editing the same node’s label, change its color and verify both clients retain the text and see the new pair. Run TypeScript checking and the production build.
