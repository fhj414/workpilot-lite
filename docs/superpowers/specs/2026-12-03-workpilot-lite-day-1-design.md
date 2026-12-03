# WorkPilot Lite Day 1 Design

## Goal

Build the first runnable slice of WorkPilot Lite: a persistent enterprise-style chat workspace with a Next.js frontend, a NestJS API, PostgreSQL storage, and a replaceable mock agent boundary. Day 1 proves the end-to-end conversation flow without adding authentication, LangGraph, MCP, RAG, Redis, or production authorization.

## Scope

Day 1 includes:

- A pnpm workspace containing `apps/web` and `apps/api`.
- PostgreSQL 18 with pgvector 0.8.7, started by Docker Compose.
- Prisma 7 migrations for conversations and messages.
- A NestJS 12 REST API under `/api/v1`.
- Server-owned demo identity and tenant-scoped conversation access.
- A mock agent that persists an assistant reply for each accepted user message.
- A Next.js 16.2 enterprise chat interface with persistent history.
- Linting, formatting, strict type checking, unit tests, API integration tests, and production builds.
- Operational documentation and environment examples without committed secrets.

Day 1 explicitly excludes LLM providers, LangGraph, MCP, RAG, Redis, real login, RBAC administration, multi-agent orchestration, checkpoints, resumability, evaluation, and production observability.

## Runtime and Dependency Policy

- Use Node.js 24 LTS, the newest LTS line supported by stable Prisma 7.
- Use pnpm 12, pinned through the root `packageManager` field.
- Use stable package releases only; no canary, beta, or release-candidate versions.
- Use Prisma 7 because Prisma 8 is not generally available.
- Pin the database image to `pgvector/pgvector:0.8.7-pg18-trixie`.
- Record exact installed dependency versions in the lockfile.

The current machine initially had Node.js 22.23.2 and pnpm 8.3.1. Node.js 26 is the newest Active LTS, but stable Prisma 7.10.1 rejects it and Prisma 8 is still a release candidate. The approved compatibility decision is therefore Node.js 24 LTS with pnpm 12 and stable Prisma 7; final verification must use that supported combination.

## Repository Layout

```text
workpilot-lite/
├── apps/
│   ├── api/
│   │   ├── prisma/
│   │   ├── src/
│   │   └── test/
│   └── web/
│       ├── public/
│       └── src/
├── docs/
│   ├── superpowers/
│   ├── architecture.md
│   └── roadmap.md
├── infra/
│   ├── docker-compose.yml
│   └── init.sql
├── .env.example
├── .gitignore
├── AGENTS.md
├── README.md
├── package.json
└── pnpm-workspace.yaml
```

## Architecture

The browser talks only to the NestJS API. The API obtains tenant and user identity from a server-side `DemoIdentityProvider`, validates request input with Zod, and delegates persistence to focused conversation and message services backed by Prisma. `MockAgentService` exposes the Day 1 assistant-response boundary; it remains independent from controllers and persistence details so a future runtime can replace it without changing HTTP contracts.

No shared package is introduced on Day 1. The API client in the web application owns the HTTP response types it consumes. This avoids premature coupling while the initial contracts are small.

## Backend Components

### Application bootstrap

The NestJS bootstrap will:

- Bind to `API_PORT`, defaulting to `4000` for local development.
- Apply the global prefix `/api/v1`.
- Enable CORS only for the configured `WEB_ORIGIN`, whose example value is `http://localhost:3000`.
- Register a global Zod validation pipe.
- Register a global exception filter that returns a consistent JSON error body.

### Configuration

Configuration is read from environment variables and validated at startup. Required database credentials are never embedded in source or Docker Compose. The committed `.env.example` documents variable names using non-secret placeholders. A local ignored `.env` may contain generated development credentials.

### Identity

`DemoIdentityProvider` returns one fixed development identity from server configuration. Controllers do not accept `tenantId` or `userId` from request bodies, query strings, or headers. Every conversation lookup and mutation includes the current tenant and user constraints.

The class and documentation will state that it is not authentication and must be replaced on Day 4.

### Validation

Zod schemas define the accepted route params and request bodies:

- Create conversation: optional non-empty title with a bounded length.
- Conversation id: UUID.
- Create message: trimmed, non-empty content with a bounded length.

Unknown input keys are rejected. Invalid requests return HTTP 400 through the common error envelope.

### Persistence

`PrismaService` manages a single Prisma Client instance and application shutdown. Services access Prisma through dependency injection.

Conversation and message queries always verify ownership. A missing or foreign conversation produces HTTP 404 so callers cannot distinguish nonexistent resources from resources belonging to another identity.

Creating a user message and its mock assistant reply runs in one Prisma transaction. If reply generation or either write fails, neither message is committed.

### Mock agent

`MockAgentService` accepts the user content and returns deterministic assistant text. It has no knowledge of HTTP, Prisma, tenant identity, or UI state. This is the only Day 1 seam intended for later LangGraph replacement.

### Health check

`GET /api/v1/health` runs `SELECT 1` through Prisma. It returns HTTP 200 with status metadata when the database is reachable and HTTP 503 through the common error path when it is unavailable.

## Data Model

### Conversation

- `id`: UUID primary key.
- `tenantId`: non-null text.
- `userId`: non-null text.
- `title`: non-null text.
- `createdAt`: timestamp with default current time.
- `updatedAt`: timestamp updated by Prisma.
- Composite index on `(tenantId, userId, updatedAt)` for the history list.

### Message

- `id`: UUID primary key.
- `conversationId`: non-null UUID foreign key.
- `role`: enum containing `user`, `assistant`, and `system`.
- `content`: non-null text.
- `createdAt`: timestamp with default current time.
- Composite index on `(conversationId, createdAt)` for ordered history.
- Foreign key to `Conversation` with cascading delete.

The first checked-in Prisma migration creates the enum, tables, indexes, and foreign key. `infra/init.sql` only enables the `vector` extension; it does not duplicate Prisma-owned tables.

## HTTP API

All endpoints use the current server-side demo identity.

- `GET /api/v1/health`: verify API and database readiness.
- `GET /api/v1/conversations`: list owned conversations by most recently updated.
- `POST /api/v1/conversations`: create an owned conversation.
- `GET /api/v1/conversations/:id/messages`: list messages for an owned conversation in chronological order.
- `POST /api/v1/conversations/:id/messages`: validate content, persist the user message and mock reply, and return both created messages.

Success responses use JSON objects or arrays directly. Errors use a stable envelope containing `statusCode`, `code`, `message`, `path`, and `timestamp`.

## Frontend Design

The desktop layout has a fixed left navigation panel and a flexible chat workspace. The sidebar contains the WorkPilot mark, product name, a primary new-conversation action, and scrollable history. The workspace shows an intentional welcome state until a conversation is selected, then renders messages and a bottom composer.

Components are divided by responsibility:

- `WorkPilotShell`: page composition and selected-conversation state.
- `Sidebar` and `ConversationList`: navigation and creation actions.
- `ChatPanel` and `MessageList`: welcome, loading, empty, and message states.
- `MessageBubble`: role-specific presentation.
- `MessageComposer`: local input, keyboard submit, disabled, and busy states.
- `useConversations` and `useMessages`: remote state transitions and refresh behavior.
- `api/client`: typed fetch wrapper, environment-based base URL, and normalized API errors.

The page fetches conversations on mount. Selecting a conversation fetches its messages. New conversation creation selects the returned conversation. Message submission trims content, rejects empty values locally, disables repeated submission while pending, appends the server-returned user and assistant records, clears the input only after acceptance, and refreshes conversation ordering. Reloading reconstructs all state from PostgreSQL.

The UI will use Tailwind CSS, accessible labels, visible focus states, semantic buttons, sufficient color contrast, responsive behavior for narrower screens, and a restrained enterprise visual style.

## Error Handling

- Network and non-2xx responses are converted to readable UI errors by the API client.
- Conversation and message loading errors remain visible with a retry path.
- Failed sends preserve the user's draft.
- Empty messages are stopped in the UI and independently rejected by the API.
- The API logs unexpected errors server-side while returning a generic message for HTTP 500.
- Database unavailability is never hidden by an in-memory fallback.

## Testing Strategy

Development follows red-green-refactor for behavior-bearing code.

Backend unit tests cover:

- Zod validation of valid, empty, oversized, and unknown input.
- Demo identity behavior.
- Mock agent deterministic replies.
- Ownership filters and foreign-conversation rejection.
- Transactional message creation and response shape.
- Exception-envelope formatting.

API integration tests run against the real Docker PostgreSQL database and cover health, conversation creation/listing, message creation/listing, persistence across requests, invalid input, and unknown or foreign conversation ids.

Frontend tests cover the API client and the main user interactions: initial loading, conversation selection, empty-submit prevention, pending-submit lockout, successful reply rendering, and surfaced API errors.

Repository verification runs, in order:

1. `pnpm lint`
2. `pnpm typecheck`
3. `pnpm test`
4. `pnpm build`

The final report records exact command output status and does not claim success for commands that could not run.

## Local Operations

The root scripts provide database start/stop, migration, development, lint, typecheck, test, and build workflows. Web runs on port 3000 and API on port 4000. README instructions cover prerequisites, environment creation, database startup, migration, development, verification, and common Docker/port/database failures.

## Day 2 Extension Direction

Day 2 can replace `MockAgentService` behind its existing boundary with a minimal LangGraph runtime, add request/run identifiers, and introduce streaming only after the runtime contract is understood. The Day 1 controller and persistence ownership rules remain unchanged unless Day 2 requirements explicitly revise the HTTP response contract.
