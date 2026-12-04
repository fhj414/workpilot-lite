# WorkPilot Lite Roadmap

## Day 1 — Persistent collaboration baseline

- pnpm monorepo with independently buildable Web and API apps
- PostgreSQL/pgvector infrastructure and checked-in Prisma migration
- server-owned demo identity and ownership-scoped conversation queries
- persistent conversation and message APIs
- replaceable deterministic Mock Agent
- enterprise chat workspace, unit tests, integration tests, and operating guide

## Day 2 — LangGraph runtime boundary

Replace `MockAgentService` with a minimal LangGraph adapter while preserving the current controller, identity, and persistence contracts. Introduce only the runtime concepts needed by the first graph: typed state, one model node, runtime errors, and observable execution metadata. Keep tool calling, RAG, and multi-agent routing out until a concrete use case requires them.

Recommended migration sequence:

1. Define a narrow `AgentRuntime` interface from the existing `generateReply` behavior.
2. Add the first LangGraph graph behind that interface and retain a deterministic fake for tests.
3. Persist runtime identifiers alongside messages only when resume/checkpoint work starts.
4. Add contract and failure-path tests before switching the default provider.

## Day 3 — Tools, knowledge, and resumability

- constrained router and tool-calling contract
- first MCP integration with allowlisted tools
- RAG ingestion/retrieval with pgvector and tenant-scoped filters
- checkpoints, resume behavior, idempotency keys, retries, and audit events
- human-in-the-loop approval at explicit high-risk tool boundaries

These capabilities should be delivered vertically rather than as an abstract framework: one supported tool and one supported knowledge workflow first.

## Day 4 — Production identity and governance

- replace `DemoIdentityProvider` with real authentication
- derive tenant and user ownership from verified server claims
- RBAC policy enforcement and cross-tenant isolation tests
- administrator-facing audit visibility where required
- secrets, retention, rate limiting, and deployment hardening

## Later — Observability and evaluation

- Langfuse traces linked to conversation, runtime, and tool execution IDs
- curated evaluation datasets and regression gates
- latency, cost, quality, and tool-success metrics
- production readiness work driven by measured failure modes
