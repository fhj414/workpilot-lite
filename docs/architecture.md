# WorkPilot Lite Architecture

## Day 2 scope

Day 2 adds one explicit LangGraph.js Agent Runtime to the persistent Day 1 baseline. It includes structured intent routing, three local tools, server-side tool authorization, bounded tool loops, PostgreSQL conversation context, and POST SSE streaming. It deliberately excludes MCP, RAG, checkpoints, HITL submission, Redis, real authentication, and multi-agent orchestration.

```mermaid
flowchart LR
  Browser["Next.js Web :3000"] -->|"JSON + POST SSE /api/v1"| API["NestJS API :4000"]
  API --> Identity["DemoIdentityProvider"]
  API --> Conversations["ConversationsService"]
  Conversations --> Runtime["AgentRuntimeService"]
  Runtime --> Router["Structured Intent Router"]
  Router --> Graph["LangGraph StateGraph"]
  Graph --> Tools["Allowlisted ToolNode"]
  Graph --> LLM["ChatOpenAI / compatible API"]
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

When a message is posted, the service first confirms ownership and obtains a reply from `AgentRuntimeService`. It then writes the user message, assistant message, and conversation timestamp in one Prisma transaction. A failed write cannot leave a one-sided exchange. `MockAgentService` was the Day 1 boundary and has been replaced by the Day 2 LangGraph runtime.

## Agent runtime

`AgentRuntimeService` converts bounded PostgreSQL history to LangChain message objects and runs an explicit graph: `START → intent_router → agent → policy_tools|travel_tools|blocked_tools|tool_limit|END`. Tool nodes return to `agent`; a run stops after at most eight tool calls. The system prompt remains server-owned and router input remains a separate human message.

`policy_question` can execute only `search_company_policy`; `travel_request` can execute only `calculate_travel_budget` and `prepare_travel_application`; `general_chat` receives no business tools. The model is given only permitted tools, and a second conditional-edge guard rejects any forbidden tool call before execution.

JSON and SSE message routes share this runtime and the same persistence transaction. LangGraph `messages`, `updates`, and `tools` stream modes are translated into a small public event protocol. Internal tool messages are not persisted or displayed as chat history.

## Operational boundaries

- API secrets and database credentials come from ignored environment files.
- CORS accepts only the configured local Web origin.
- The database health endpoint executes `SELECT 1`; it is not a static liveness response.
- pgvector remains enabled only at the infrastructure level; no embeddings or vector columns exist on Day 2.
- The Docker volume preserves data across normal container restarts.
