# 20. AI sidebar shell

Extend the existing `EditorAiPanel` in the React and Inertia workspace with a chat composer and a specification tab. This feature establishes the interface for the AI Architect and Specs workflows using local UI state and sample content. [Project overview](../project-overview.md)

## Workspace integration

- Build on `resources/js/components/editor/editor-ai-panel.tsx`. Keep `Editor.tsx` in control of the active panel and use the existing `EditorNavbar` toggle in authorized project workspaces. The project picker has no AI toggle or panel.
- Preserve the floating right-side layout, dark surface, mobile backdrop, and reduced-motion behavior. The open panel overlays the canvas at its existing bounds. Keep it inert when closed.
- Use **AI Workspace** as the panel heading with a Lucide bot icon and an accessible close button. Focus the close button on open. Return focus to the navbar toggle after closing with the button, Escape, or the mobile backdrop.
- Reuse the existing shadcn `Tabs`, `Button`, `Textarea`, and card or scroll components where appropriate. Use the tokens defined in `resources/css/globals.css`, including `bg-surface/95`, `border-surface-border`, `text-copy-primary`, `text-copy-muted`, `bg-ai`, and `text-ai-text`. [UI context](../ui-context.md)

## AI Architect tab

- Open on **AI Architect** by default. Keep the chat history scrollable with the composer reachable at the bottom on desktop and narrow screens.
- Show an empty state with these starter prompts.
  - **Design an e-commerce backend**
  - **Create a chat app architecture**
  - **Build a CI/CD pipeline**
- Prompt chips fill and focus the composer for editing. Give the auto-resizing textarea an accessible label and let it scroll beyond its maximum height. Send or Enter submits nonblank text, and Shift+Enter inserts a newline. Respect IME composition and preserve native text editing when the textarea has focus.
- In this shell, submitting adds a local user message and clears the composer. Provide a message layout for right-aligned user messages and left-aligned assistant messages. Verify the assistant layout with fixture content. Make the preview nature of the chat clear to users.
- Keep the active tab, draft, and local chat history while the panel is closed and reopened in the same workspace. Reset them when the active project changes.

## Specs tab

- Show **Generate Spec** and a card labeled **Example spec** with a file icon, title, and short Markdown excerpt. Show the Generate Spec and Download actions as disabled with a shared explanation that spec generation will be available in a later feature.
- Let both tabs use the keyboard controls provided by shadcn. Keep the tab list and active content usable on narrow screens and with the onscreen keyboard open.

## Scope

This increment covers the workspace panel and its client-side interactions. The later generation features will use the Laravel AI SDK with Redis queues and Horizon for architecture and spec generation. Generated Markdown will use project-scoped metadata in PostgreSQL and private R2 storage. [Architecture context](../architecture-context.md)

## Check when done

- Open the panel in an authorized workspace at desktop and narrow widths. Check focus, dismissal, reduced motion, tab keyboard navigation, scrolling, and canvas bounds. Check project switching and the project picker.
- Verify prompt selection, empty submission, Enter, Shift+Enter, IME composition, and local message rendering. Check that reopening the panel preserves state for the same project.
- Verify the example card and disabled actions. Run `npm run typecheck` and `npm run build`.
