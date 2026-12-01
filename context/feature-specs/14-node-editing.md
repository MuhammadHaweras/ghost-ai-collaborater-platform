# 14. Resize nodes and edit labels

Extend the [shape renderer](13-node-shape.md) with two editing gestures. Keep node IDs and shape definitions stable throughout both operations.

## Resize and label interactions

- Show subtle resize handles on selected nodes. Enforce minimum dimensions so handles and label space remain usable. Preserve the square aspect ratio for circles. When dragging a top or left handle, commit the resulting position and dimensions together to the shared node.
- Double-click the centered label area to replace the label with a focused textarea in the same position. Show a centered placeholder for an empty label and keep that hint out of the document.
- Update the node’s label in Yjs as the user types. Blur or Escape closes the editor and retains the current text. Keep the textarea’s focus and caret local. Text selection, typing, and pointer gestures inside the textarea must not drag or delete the node or pan the canvas.
- Apply changes to the edited fields. If another client moves or recolors the node during typing, preserve both edits. If it deletes the node, dismiss the editor without recreating the node.

## Check when done

Resize from opposite corners down to the minimum, edit and clear a label, and exit by blur and Escape. In a second client, confirm position, dimensions, and label updates and verify that editing focus stays with the first user. Run TypeScript checking and the production build.
