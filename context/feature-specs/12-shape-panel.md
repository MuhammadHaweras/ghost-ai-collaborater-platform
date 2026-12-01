# 12. Shape panel and node creation

Add a floating pill-shaped toolbar at the bottom center of the [shared canvas](11-yjs-hocuspocus-setup.md). Each labeled icon button represents one shape from `NODE_SHAPES` — rectangle, diamond, circle, pill, cylinder, or hexagon.

## Drag and drop

- Use one shape definition for the button, drag payload, and default dimensions. Rectangles are wider than tall, circles start square, and diamonds leave room for a centered label.
- Accept shape drops on the active canvas. Validate the dragged shape and dimensions against the shared definitions. Ignore malformed or unrelated drops. Convert the pointer’s screen position to flow coordinates using the current pan and zoom.
- On a valid drop, insert one `canvasNode` into the active Yjs document with a collision-resistant ID, the chosen shape and dimensions, the drop position, an empty label, and the default neutral palette choice. Render a simple bordered rectangle with centered label space until [shape rendering](13-node-shape.md) lands.

## Check when done

Drop each shape after panning and zooming. Check its position, dimensions, and defaults on both connected clients. Two users dropping the same shape simultaneously must create two distinct nodes. Cancel a drag and try an unrelated drop; both leave the graph unchanged. Run TypeScript checking and the production build.
