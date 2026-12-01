# 15. Connect nodes and edit edge labels

Use the edge contract from the [base canvas](10-base-canvas.md) to connect the six node shapes. Connections and saved labels belong to the project’s Yjs graph.

## Handles, paths, and labels

- Give each node a stable handle ID on the top, right, bottom, and left. Use small white dots with a dark border, revealed on hover or focus. With loose connections enabled, any side can start a connection or receive one.
- Create a `canvasEdge` with a collision-resistant ID, both endpoint IDs, and the chosen handle IDs. Use a thin light smooth-step path with rounded ends and a target arrowhead. Dim it at rest and brighten it on hover or selection. Enlarge the hit area independently of the visible stroke. [Edge style](../ui-context.md)
- Double-click the edge to edit its label. Position an input using React Flow’s `EdgeLabelRenderer` and the label coordinates returned by `getSmoothStepPath`. Grow the input with the text. Blur, Enter, or Escape commits the current value to the edge data. Show saved labels as small pill badges and an empty-label hint only on an active edge.
- Keep the input draft and hover state local. Label interactions must not pan the canvas or drag nodes. When a node is removed, remove incident edges in the same graph operation. Discard a pending label edit if its edge disappears.

## Check when done

Connect different sides of two nodes and move or resize a node. Verify that the arrow stays on the chosen target handle and the label follows the path. Check the hit area, all three label commit gestures, and empty labels. Verify creation, label changes, and deletion from a second client. Run TypeScript checking and the production build.
