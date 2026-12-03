# 28. Spec persistence, preview, and download

Persist generated Markdown through Laravel Filesystem. Keep project and artifact metadata in PostgreSQL and use the existing private Cloudflare R2 storage setup, with a private local disk for development and tests. [Spec generation flow](27-spec-generation-flow.md) · [Architecture context](../architecture-context.md)

## Publish a spec

- Add an Eloquent `ProjectSpec` model and a projects-module migration. Store the spec ID, project ID, linked spec run, object key, filename, and creation timestamp. Enforce at most one spec per run. Store the Markdown in the private object.
- Reserve a stable spec ID before the first write and use `specs/{projectId}/{specId}.md` as the object key. Generate a safe `.md` filename on the server and keep it in the metadata so the list, preview, and download display the same name.
- Confirm the file write before exposing the spec. Publish the metadata and mark the run completed in the same PostgreSQL transaction. If a worker loses its response or stops after writing the file, a retry uses the same spec ID and key and can finish from the durable artifact. Distinguish an absent object from a storage error. A failed write keeps the spec out of the list and lets the job retry or record a safe failure.
- Allow successful generations to produce separate downloadable specs for the project. The list is a collection of outputs without a versioning, comparison, or review workflow.
- Send a typed `specs-changed` stateless event after publication commits. The event signals clients to refresh the authorized list and carries no artifact content or location.

## Project routes

Use named routes in the projects module's existing web session group and apply `ProjectPolicy::view`. Resolve each spec through the bound project's records and serve published specs. Return private, non-cacheable responses.

| Method and path | Contract |
| --- | --- |
| `GET /projects/{project}/specs` | Return a page of metadata ordered newest first with stable ordering and a cursor for earlier results. Include the spec ID, filename, creation timestamp, and Laravel preview and download URLs. |
| `GET /projects/{project}/specs/{spec}` | Return `{ markdown }` for the authorized preview. |
| `GET /projects/{project}/specs/{spec}/download` | Stream the file as a `text/markdown` attachment using the stored filename. |

- Serve previews and downloads through Laravel after the project and spec access checks. Keep bucket URLs and object keys internal. A spec from another project is outside the bound project's records. Return a safe error for a missing file or temporary storage outage, and preserve the metadata for recovery.

## Checks

- Use a fake filesystem to verify the object key, Markdown bytes, attachment headers, stable list order, preview content, and one published spec per retried run. Simulate failed writes and recovery after the write succeeds but publication fails.
- Verify owner and verified collaborator reads and downloads, protection from unrelated and unverified users, cross-project spec IDs, missing files, and unavailable storage.
- Run the projects-module tests and check private R2 writes and authorized reads in the target environment.
