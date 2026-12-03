# 23. Design agent and shared canvas updates

Extend the queued design job from Feature 22 to generate an initial graph or apply a targeted edit to an existing graph. Laravel runs the agent, and Hocuspocus applies the result to the project's live Yjs document. [Design run API](22-design-agent-api.md) · [Canvas autosave](21-canvas-autosave.md)

## Laravel AI SDK and Gemini

- Install a compatible version of `laravel/ai` when implementing this feature. Configure its `gemini` provider in `config/ai.php` with `'key' => env('GOOGLE_AI_API_KEY')`, and select Gemini explicitly for the design agent. Add `GOOGLE_AI_API_KEY=` to `.env.example` during implementation. The actual key belongs in Laravel's `.env` or the PHP worker's deployment environment. [Laravel AI SDK configuration](https://laravel.com/docs/13.x/ai-sdk#configuration) · [SDK provider configuration](https://github.com/laravel/ai/blob/1.x/config/ai.php)
- Use a structured-output agent. Provide the saved prompt, relevant project context, and the current graph read from the authorized room. Require a short user-facing summary and a bounded list of allowed canvas operations. Validate the result in Laravel before sending it to the collaboration service. [Laravel AI SDK structured output](https://laravel.com/docs/13.x/ai-sdk#structured-output)
- Support adding, moving, resizing, editing, and deleting nodes, plus adding and deleting edges. Use the existing node shapes, colors, labels, dimensions, and edge handles in `resources/js/types/canvas.ts` and the layout guidance in the UI context. Resolve references to new nodes within the plan, assign stable IDs on the application side, and reject invalid references. [UI context](../ui-context.md)

## Apply through Hocuspocus

- Add a server-authenticated interface for Laravel to read the current graph and submit a validated plan to `app-modules/projects/collaboration/server.mjs`. Derive the document name from the bound project. Use the already-loaded room or its normal snapshot-backed load path when no browsers are connected. Recheck the requesting user's project access before calling Gemini and before submitting changes.
- Validate the whole plan against the latest room graph before mutating it. Preserve unrelated collaborator edits. If the plan would overwrite a field changed since generation began or references an entity that no longer exists, fail the run with an actionable reason. Apply accepted changes in one Yjs transaction using the existing graph contract, including removal of incident edges when deleting a node.
- Use the run ID to deduplicate operations. Record the applied run in the same Yjs transaction as the graph changes and keep that marker in the autosaved update. Protect markers at the collaboration boundary so clients cannot forge or remove them. Keep the validated result available for retries after a lost response or service restart. Mark the run completed once Feature 21 acknowledges persistence for the applied revision.
- Persist the run phase as it reads, generates, applies, and saves. Store the validated summary for the final assistant message in Feature 26. Retry transient failures and report terminal failures in the run record with a safe reason. Keep the existing browser subscription and local undo scope for human edits. [AI activity](24-ai-presence-state.md)

## Checks

- Use SDK fakes to verify blank-canvas generation, targeted edits, invalid output, provider failure, and access revoked while a job is queued.
- Verify with two clients that the result arrives through the existing Yjs room. Run a job while the room has no connected browsers, then open the workspace and check the result. Cover concurrent edits, replay, storage failures, and recovery of the applied revision after restarting Hocuspocus.
- Run the projects-module and collaboration tests. Smoke-test Gemini from the configured Laravel worker with `GOOGLE_AI_API_KEY`.
