# Ghost AI

Ghost AI is a real-time collaborative workspace for software architecture. Start from a template or describe a system in plain English, refine the design together on a shared canvas, then generate, preview, and download a Markdown technical spec.

[Open the hosted demo](https://ghost-ai-collaborater-platform.vercel.app/) · [Architecture notes](context/architecture-context.md)

## Deployment

| Component | Where it runs | What it does |
| --- | --- | --- |
| Web app | Vercel, using the root `Dockerfile` and FrankenPHP/Caddy | Serves Laravel 13, React, Inertia, TypeScript, and the React Flow canvas |
| Collaboration | Render, using [`render.yaml`](render.yaml) | Runs Hocuspocus and Yjs for WebSocket sync, presence, and cursors |
| AI worker | Laravel Horizon daemon on Vercel (`iad1`) | Processes design and spec jobs from the Redis `ai` queue |
| Queue | Upstash Redis over TCP/TLS | Holds queued and retrying jobs |
| Database | Neon Postgres | Stores users, projects, memberships, run state, and file references |
| File storage | Private Neon Object Storage (S3-compatible) | Stores canvas snapshots and generated Markdown; shared by the web app and worker |
| AI provider | Google Gemini via the Laravel AI SDK | Produces structured design changes and Markdown specs |

Laravel controls project access with Fortify, Socialite, and policies. Render keeps active rooms in memory and saves snapshots through an authenticated Laravel endpoint. Vercel's web container and worker do not share a local filesystem. Use the private bucket for hosted artifacts, not the Laravel `local` disk.

### Configure or reproduce the hosted deployment

1. **Vercel and Neon Postgres:** Import the repository as a Vercel container project. Use [`.env.vercel.example`](.env.vercel.example) as a template for **Production** environment variables. Set `GHOST_AI_VERCEL=1`, `APP_URL`, a stable `APP_KEY`, and the Neon `DB_URL`. The Vercel container does not migrate at startup. Check `php artisan migrate:status` against the intended Neon branch and run `php artisan migrate --force` from a trusted deployment environment if changes are pending.
2. **Private files:** Create a private bucket on the Neon branch used by Production and set `AWS_BUCKET` to its exact name. Set `COLLABORATION_SNAPSHOT_DISK=s3` and `PROJECT_SPEC_DISK=s3`. With integration prefix `GHOST_AI`, Laravel can use the supplied `GHOST_AI_AWS_ENDPOINT_URL_S3`, `GHOST_AI_AWS_REGION`, `GHOST_AI_AWS_ACCESS_KEY_ID`, and `GHOST_AI_AWS_SECRET_ACCESS_KEY` together when `AWS_ENDPOINT` is unset. An explicit `AWS_ENDPOINT` selects the regular `AWS_*` settings instead, for example for an existing R2 bucket. Make sure the credential can read and write the private bucket.
3. **Render:** Deploy the Blueprint from `main` and set `COLLABORATION_LARAVEL_URL` to the Vercel Production HTTPS origin. Generate three distinct values (for example, run `openssl rand -hex 32` three times). For each of `COLLABORATION_SECRET`, `COLLABORATION_SNAPSHOT_SECRET`, and `COLLABORATION_DESIGN_SECRET`, use the same value in Render and Vercel. In Vercel, use the actual Render hostname with `wss://` for `COLLABORATION_URL` and `https://` for `COLLABORATION_DESIGN_URL`. Keep the Render bind host and port from the Blueprint; do not put those in the public URLs.
4. **Upstash and Gemini:** Set `QUEUE_CONNECTION=redis`, `REDIS_CLIENT=phpredis`, `REDIS_HOST=tls://<upstash-host>`, and the TCP port and write-capable `REDIS_PASSWORD` from Upstash. Do not use the REST endpoint. Leave `REDIS_URL` unset when using separate connection fields. Set `GOOGLE_AI_API_KEY`; use `GOOGLE_AI_DESIGN_MODEL` and `GOOGLE_AI_SPEC_MODEL` to configure them independently.
5. **Sign-in and mail:** If using GitHub or Google sign-in, register the Production callback URL ending in `/auth/github/callback` or `/auth/google/callback` with the provider. The template's `MAIL_MAILER=array` does not deliver mail. Use a real mail transport if the demo needs verification or password reset links.
6. **Deploy and test:** Wait for Render to be live, then deploy Vercel Production so it picks up the saved environment. In a fresh project, add a node, wait for **Saved**, and reload. Check that the node returns. For the AI smoke test, confirm Redis quota is available, scale `horizon` to one instance in `iad1`, generate a design, then preview and download a new spec.

Keep secrets in the providers' dashboards, never in Git. Render's Free service can sleep when idle. Horizon starts at zero instances in [`vercel.json`](vercel.json); an idle worker still polls Redis and can exhaust the Upstash Free allowance. For an occasional demo, scale Horizon back to zero after the test jobs finish. Manual canvas edit/save/reload can be tested without an AI worker. A missing old artifact is not restored by changing the disk setting.

## Local development

Use PHP 8.3+, Composer, Node.js 24, and npm. Docker Compose is useful for Redis and the Linux Horizon worker.

For a new checkout, copy `.env.example` to `.env` and run:

```sh
composer install
npm install --ignore-scripts
php artisan key:generate
php -r "file_exists('database/database.sqlite') || touch('database/database.sqlite');"
php artisan migrate
```

Run `php artisan serve` and `npm run dev` in separate terminals. For local-only canvas testing, set `COLLABORATION_SNAPSHOT_DISK=local` and `PROJECT_SPEC_DISK=local`, generate the three collaboration secrets, and run `npm run collaboration` in another terminal. The example environment points a local WebSocket client to port 1234 and Laravel to port 8000.

To exercise AI jobs locally, use PostgreSQL reachable from both Laravel and the worker container, enable the PHP Redis extension, set `QUEUE_CONNECTION=redis` and a Gemini API key, and run `docker compose up --build -d redis collaboration horizon` using [`compose.yaml`](compose.yaml) (use its collaboration container instead of the standalone Node process). The worker mounts Laravel's private storage directory. Configure `AI_WORKER_DB_HOST` and `COLLABORATION_DOCKER_LARAVEL_URL` as needed for your Docker host. [`compose.production.yaml`](compose.production.yaml) and [`.env.production.example`](.env.production.example) are a separate self-hosted option, not the Vercel deployment.

```sh
npm run typecheck
npm run test:collaboration
npm run build
composer test
```

## Project context

- [Project overview](context/project-overview.md)
- [Code standards](context/code-standards.md)
- [Development workflow](context/ai-workflow-rules.md)
- [UI context](context/ui-context.md)
- [Progress tracker](context/progress-tracker.md)
