# Ghost AI

## Overview

Ghost AI is a real-time collaborative system design workspace. Users describe a system in plain English, an AI agent maps that system onto a shared canvas, collaborators refine the architecture, and the app generates a technical specification from the resulting graph.

The target is a Laravel 13 modular monolith using `internachi/modular`, with a React, Inertia, and TypeScript workspace. Docker Compose is the initial deployment target.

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
- Canvas snapshots persisted to private Cloudflare R2.

### Starter System Designs

- The Create Project dialog previews prebuilt system designs and defaults to a blank canvas. The initial catalog covers microservices, CI/CD pipelines, and event-driven systems.
- Source-controlled templates use the same graph schema as user-created designs. A selected template creates editable nodes and edges when the new project’s live room syncs. [Starter canvas templates](feature-specs/18-starter-templates.md)

### AI Architecture Generation

- The Laravel AI SDK generates a system design from a user-supplied prompt.
- Output is structured as canvas nodes and edges written into the shared room.
- Laravel queues run generation on Redis, with Horizon for monitoring.

### Spec Generation

- The current canvas graph is converted into a Markdown technical specification.
- Markdown is written to R2. PostgreSQL stores the related spec metadata and object key.
- Users can view and download generated specs.

## Scope

### In Scope

- Authentication and route protection
- Project creation and ownership
- Collaborator access by project
- Starter system design template library and import
- Real-time shared canvas with nodes, edges, and presence
- AI-powered architecture generation from prompts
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
