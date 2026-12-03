# Ghost AI

## Overview

Ghost AI is a real-time collaborative system design workspace. Users describe a system in plain English, an AI agent maps that system onto a shared canvas, collaborators refine the architecture, and the app generates a technical specification from the resulting graph.

The target is a Laravel 13 modular monolith using `internachi/modular`, with a React, Inertia, and TypeScript workspace. Docker Compose runs the stack on a single host. A portfolio deployment can serve the same Laravel and Inertia app from a Vercel container, with a separate collaboration service and a queue worker started for demos.

## Goals

1. Let authenticated users create and manage architecture projects.
2. Provide a collaborative real-time canvas for system design.
3. Let users import prebuilt starter system designs into the canvas.
4. Let AI generate an initial architecture from a natural language prompt.
5. Let collaborators refine the generated architecture.
6. Convert the final graph into a persistent Markdown technical spec.

## Core User Flow

1. User signs in.
2. User opens an existing project or creates a blank project or a project from a starter template.
3. User enters the project workspace.
4. User prompts the AI to generate or extend the system design.
5. AI generates nodes and edges in the shared canvas.
6. Collaborators edit and refine the design.
7. User triggers spec generation.
8. App persists the generated Markdown spec.
9. User reviews or downloads the spec.

## Features

### Authentication and Projects

- Session sign-in with a password, Google, or GitHub. Signed-in users can update their profile email and connect providers in profile settings.
- Project creation, ownership, and collaborator access with Eloquent and Laravel policies. Collaborators verify their account email to access projects shared with them.
- Project list and workspace navigation.

### Collaborative Canvas

- React Flow for node and edge editing, with Yjs and Hocuspocus for real-time collaboration.
- Live cursors and presence through Yjs Awareness.
- Laravel Filesystem saves and restores Yjs snapshots. Deployment uses private Cloudflare R2, with a private filesystem option for local development.

### Starter System Designs

- The Create Project dialog previews prebuilt system designs and defaults to a blank canvas. The initial catalog covers microservices, CI/CD pipelines, and event-driven systems.
- Source-controlled templates use the same graph schema as user-created designs. A selected template creates editable nodes and edges when the new project’s live room syncs. [Starter canvas templates](feature-specs/18-starter-templates.md)

### AI Architecture Generation

- The AI Workspace panel provides a shared AI Architect chat with starter prompts and a Specs tab for generated Markdown specifications.
- Design jobs use Google Gemini through the Laravel AI SDK on a Redis queue monitored by Horizon. Laravel configures the Gemini provider from `GOOGLE_AI_API_KEY` in its server environment. [Design run API](feature-specs/22-design-agent-api.md) · [Design agent](feature-specs/23-design-agent-logic.md)
- An authorized project member submits a prompt to generate or extend the current design. Laravel validates the proposed operations, and Hocuspocus applies them to the live Yjs room. Existing clients receive the edits through the same connection they use for manual edits.
- The project shares the run's activity, prompts, and assistant summaries. PostgreSQL stores runs and messages so the sidebar can recover them after a reload. [Shared AI activity](feature-specs/24-ai-presence-state.md) · [Chat history](feature-specs/25-sidebar-chat-feed.md) · [Functional AI chat](feature-specs/26-ai-chat-functional.md)

### Spec Generation

- Authorized project members can generate a Markdown technical specification from the saved graph. The queued worker uses the same Laravel AI SDK and Gemini configuration as design jobs. [Spec generation flow](feature-specs/27-spec-generation-flow.md)
- Laravel writes Markdown to private R2, or a private local disk in development, and stores the spec metadata and object key in PostgreSQL. [Spec persistence and downloads](feature-specs/28-spec-persistence-download.md)
- Members can follow the shared run, browse published specs, preview Markdown, and download the original file from the Specs tab. [Specs tab integration](feature-specs/29-spec-ui-integration.md)

## Scope

### In Scope

- Authentication and route protection
- Project creation and ownership
- Collaborator access by project
- Starter system design template library and import
- Real-time shared canvas with nodes, edges, and presence
- AI-powered architecture generation from prompts
- Shared design run status and per-project AI Architect chat history
- AI-powered Markdown spec generation from the canvas graph
- PostgreSQL metadata and private R2 storage for snapshots, specs, and uploaded assets
- Spec download

### Out Of Scope

- Billing and subscription systems
- Enterprise permission tiers beyond owner and collaborator
- Versioned spec history and review workflows
- Multi-environment deployment automation beyond the initial Docker Compose setup
- Mobile-native applications

## Success Criteria

1. A signed-in user can create and open a project.
2. Multiple users can collaborate in the same canvas simultaneously.
3. A user can create a project from a prebuilt starter design.
4. AI can generate an architecture into the shared room from a prompt.
5. The graph can be converted into a persisted Markdown spec.
6. Project metadata and generated artifacts are stored in the correct layers.
