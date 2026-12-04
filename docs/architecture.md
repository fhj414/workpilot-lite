# WorkPilot Lite Architecture

## Day 1 scope

Day 1 establishes a small, persistent collaboration baseline: one Next.js workspace, one NestJS API, and one PostgreSQL database. It deliberately does not include an LLM provider, LangGraph, MCP, RAG, Redis, real authentication, multi-agent orchestration, or an RBAC administration console.

```mermaid
flowchart LR
  Browser["Next.js Web :3000"] -->|"JSON over /api/v1"| API["NestJS API :4000"]
  API --> Identity["DemoIdentityProvider"]
  API --> Conversations["ConversationsService"]
  Conversations --> Agent["MockAgentService"]
  Conversations --> Prisma["Prisma 7"]
  Prisma --> DB["PostgreSQL 18 + pgvector"]
```

## Request flow

The browser owns presentation state only. `api-client.ts` is the HTTP boundary, while `useConversations` and `useMessages` coordinate loading, selection, sending, duplicate-submit prevention, stale-response protection, and user-facing errors.

NestJS applies the `/api/v1` prefix, local-development CORS policy, Standard Schema validation backed by Zod, and a global exception filter. Controllers pass validated inputs to `ConversationsService`; the service owns authorization predicates and persistence.

## Identity and ownership

`DemoIdentityProvider` returns a fixed server-configured `tenantId` and `userId`. The browser cannot supply either value. Every conversation list and message operation applies this identity at the database query boundary; missing and foreign conversations produce the same `404` response.

This provider is a development fixture, not authentication. Day 4 replaces it with verified user and tenant claims and introduces formal RBAC and tenant isolation tests.

## Persistence and transaction boundary

PostgreSQL is the only application state store. Prisma migrations create `Conversation` and `Message`, a `MessageRole` enum, ownership and chronological indexes, plus a cascading message foreign key.

When a message is posted, the service first confirms ownership and obtains a reply from `MockAgentService`. It then writes the user message, assistant message, and conversation timestamp in one Prisma transaction. A failed write cannot leave a one-sided exchange.

## Agent replacement seam

`MockAgentService` is isolated behind the agent module and has no controller or database responsibilities. A later LangGraph runtime can replace this reply boundary without moving identity checks, HTTP validation, or persistence into the runtime. Day 1 intentionally avoids defining speculative graph, tool, checkpoint, and event abstractions.

## Operational boundaries

- API secrets and database credentials come from ignored environment files.
- CORS accepts only the configured local Web origin.
- The database health endpoint executes `SELECT 1`; it is not a static liveness response.
- pgvector is enabled now only at the infrastructure level; no embeddings or vector columns exist on Day 1.
- The Docker volume preserves data across normal container restarts.
