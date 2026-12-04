# WorkPilot Lite Roadmap

## Day 1 — Persistent collaboration baseline

- pnpm monorepo with independently buildable Web and API apps
- PostgreSQL/pgvector infrastructure and checked-in Prisma migration
- server-owned demo identity and ownership-scoped conversation queries
- persistent conversation and message APIs
- replaceable deterministic Mock Agent
- enterprise chat workspace, unit tests, integration tests, and operating guide

## Day 2 — LangGraph runtime boundary

Implemented as a single-agent vertical slice while preserving the Day 1 identity and persistence contracts:

- explicit typed `StateGraph` with intent, messages, and bounded tool-call state
- structured intent routing for policy, travel, and general chat
- three local, tested tools behind per-intent server allowlists
- ChatOpenAI-compatible provider configuration without mock fallback
- PostgreSQL conversation history conversion and final-answer persistence
- POST SSE tokens, graph status, tool lifecycle, completion, and sanitized error events
- chunk-safe Web streaming with real backend-derived activity UI

Runtime identifiers and internal tool messages are intentionally not persisted until checkpoint/resume work.

## Day 3 — Knowledge and external tool integration

- tenant-scoped RAG ingestion and retrieval with pgvector
- first MCP integration behind the existing allowlist and tool registry
- prompt-injection boundaries for retrieved documents and external tool results
- retrieval citations, ingestion status, and focused evaluation fixtures

These capabilities should be delivered vertically rather than as an abstract framework: one supported tool and one supported knowledge workflow first.

## Day 4 — Production identity and governance

- replace `DemoIdentityProvider` with real authentication
- derive tenant and user ownership from verified server claims
- RBAC policy enforcement and cross-tenant isolation tests
- checkpoints, resume behavior, idempotency keys, retries, and audit events
- human-in-the-loop approval at explicit high-risk tool boundaries
- administrator-facing audit visibility where required
- secrets, retention, rate limiting, and deployment hardening

## Later — Observability and evaluation

- Langfuse traces linked to conversation, runtime, and tool execution IDs
- curated evaluation datasets and regression gates
- latency, cost, quality, and tool-success metrics
- production readiness work driven by measured failure modes
