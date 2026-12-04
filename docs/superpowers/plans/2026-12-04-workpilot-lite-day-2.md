# WorkPilot Lite Day 2 Agent Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Day 1 mock reply with a production-shaped single-agent LangGraph.js runtime, allowlisted local tools, PostgreSQL context, and POST SSE streaming.

**Architecture:** An explicit `StateGraph` routes intent, invokes a tool-capable model with intent-specific bindings, validates tool calls server-side, runs `ToolNode`s, and loops with an eight-call cap. `ConversationsService` remains the ownership/persistence boundary and exposes one shared execution path to JSON and SSE transports.

**Tech Stack:** Node.js 24, TypeScript 6 strict, NestJS 12, Prisma 7/PostgreSQL, LangGraph 1.7, LangChain Core 1.5, LangChain OpenAI 1.8, Zod 4, Next.js 16, React 19, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-04-workpilot-lite-day-2-design.md`

## Global Constraints

- Preserve existing PostgreSQL tables and Day 1 data; no migration is required.
- Keep `DemoIdentityProvider` as the sole ownership source.
- Use a real explicit `StateGraph` and `ToolNode`; do not substitute a named service or mock runtime in production.
- Never fall back to a mock model when LLM configuration is missing.
- Never expose API keys, raw secret headers, provider stacks, or front-end model credentials.
- Tool calls are allowlisted by intent and capped at eight per run.
- Tests use fake model providers and make no real model/network calls.

---

### Task 1: Stable dependencies and model configuration

**Files:**

- Modify: `apps/api/package.json`
- Modify: `pnpm-lock.yaml`
- Modify: `.env.example`
- Modify: `apps/api/src/config/environment.ts`
- Test: `apps/api/src/config/environment.spec.ts`
- Create: `apps/api/src/agent/llm/llm-provider.service.ts`
- Test: `apps/api/src/agent/llm/llm-provider.service.spec.ts`

**Interfaces:**

- Produces `LLMProviderService.classifyIntent(messages)` and `LLMProviderService.invokeAgent(messages, tools, options)`.
- Produces `LLMConfigurationError` for missing `LLM_API_KEY`/`LLM_MODEL`.

- [ ] Add failing tests for blank optional environment variables, numeric defaults, and missing runtime configuration.
- [ ] Run `pnpm --filter @workpilot/api test:unit -- environment llm-provider` and confirm failures are caused by missing behavior.
- [ ] Install exact stable-compatible dependencies: `@langchain/langgraph@1.7.7`, `@langchain/core@1.5.2`, and `@langchain/openai@1.8.6`; pin one Core version through root pnpm overrides if the lockfile shows duplicates.
- [ ] Implement lazy `ChatOpenAI` construction with `{ apiKey, model, timeout, maxRetries, configuration: baseURL ? { baseURL } : undefined }` and a `nostream` structured router model.
- [ ] Re-run focused tests and confirm green.

### Task 2: Deterministic business tools

**Files:**

- Create: `apps/api/src/agent/tools/search-company-policy.tool.ts`
- Create: `apps/api/src/agent/tools/calculate-travel-budget.tool.ts`
- Create: `apps/api/src/agent/tools/prepare-travel-application.tool.ts`
- Create: `apps/api/src/agent/tools/tool-registry.ts`
- Test: matching `*.spec.ts` files in `apps/api/src/agent/tools/`

**Interfaces:**

- Produces `searchCompanyPolicyTool`, `calculateTravelBudgetTool`, `prepareTravelApplicationTool`.
- Produces `ToolRegistry.getAllowedTools(intent)` and `ToolRegistry.isAllowed(intent, name)`.

- [ ] Write failing validation/output tests using literal expected results: simulated policy source/category, a hand-calculated three-day budget, invalid negative inputs, invalid date order, and draft-only output.
- [ ] Run the tool specs and confirm expected failures.
- [ ] Implement Zod schemas, pure handlers, and LangChain `tool()` wrappers returning JSON strings.
- [ ] Write and fail registry tests showing policy, travel, and general-chat allowlists.
- [ ] Implement the registry with immutable per-intent lists and name checks; re-run tool tests.

### Task 3: State, router, and graph loop

**Files:**

- Create: `apps/api/src/agent/graph/agent.state.ts`
- Create: `apps/api/src/agent/graph/intent-router.ts`
- Create: `apps/api/src/agent/graph/agent.graph.ts`
- Create: `apps/api/src/agent/prompts/system.prompt.ts`
- Test: `apps/api/src/agent/graph/intent-router.spec.ts`
- Test: `apps/api/src/agent/graph/agent.graph.spec.ts`

**Interfaces:**

- Produces `AgentState` with reduced `messages`, `intent`, and additive `toolCallCount`.
- Produces `createAgentGraph({ modelProvider, toolRegistry, onEvent })` returning a compiled graph.

- [ ] Write failing router tests for three classifications, latest-human-message selection, safe fallback, and system/user role separation.
- [ ] Implement `intentSchema` and the independent router node.
- [ ] Write failing graph tests with a sequence fake model: direct answer, tool call followed by answer, blocked tool, and eight-call limit.
- [ ] Implement explicit nodes and conditional edges: `START → intent_router → agent → policy_tools|travel_tools|blocked_tools|tool_limit|END`.
- [ ] Verify `ToolNode` produces `ToolMessage`s, tool nodes return to agent, and the allowlist blocks execution independently of the prompt.

### Task 4: Runtime context and event stream

**Files:**

- Create: `apps/api/src/agent/agent-runtime.types.ts`
- Create: `apps/api/src/agent/agent-runtime.service.ts`
- Test: `apps/api/src/agent/agent-runtime.service.spec.ts`
- Modify: `apps/api/src/agent/agent.module.ts`
- Delete: `apps/api/src/agent/mock-agent.service.ts`
- Delete: `apps/api/src/agent/mock-agent.service.spec.ts`

**Interfaces:**

- Produces `AgentRuntimeService.run({ history, content, signal, onEvent })` returning `{ content, intent, toolCallCount }`.
- Emits typed internal events that map one-to-one to the SSE protocol.

- [ ] Write failing tests for role conversion, trusted system prompt retention, newest-40/history character trimming, no duplicate latest user message, token filtering, and abort forwarding.
- [ ] Implement message conversion and graph streaming using `streamMode: ["messages", "updates", "tools"]`.
- [ ] Emit status from updates, tool lifecycle from tools mode, and final-agent tokens only from messages mode.
- [ ] Extract the final non-tool-calling `AIMessage`; throw a sanitized runtime error when no answer exists.
- [ ] Re-run runtime and graph tests.

### Task 5: Shared JSON/SSE conversation execution

**Files:**

- Modify: `apps/api/src/conversations/conversations.service.ts`
- Modify: `apps/api/src/conversations/conversations.controller.ts`
- Create: `apps/api/src/conversations/sse-event.ts`
- Modify: `apps/api/src/conversations/conversations.service.spec.ts`
- Modify: `apps/api/test/api.e2e-spec.ts`

**Interfaces:**

- `createMessage(id, input)` and `streamMessage(id, input, observer)` both call one private execution method.
- Controller adds `POST /conversations/:id/messages/stream` with POST body validation and SSE response framing.

- [ ] Change service tests to a fake `AgentRuntimeService`; add failing ownership-before-history, history forwarding, atomic persistence, and runtime-failure tests.
- [ ] Implement owned-history loading and shared execution without changing the Prisma schema.
- [ ] Add failing SSE serializer/controller tests for headers, ordered events, sanitized errors, and disconnected requests.
- [ ] Implement `text/event-stream`, `no-cache`, `keep-alive`, blank-line framing, flush support, abort handling, and `completed` persistence payload.
- [ ] Update E2E test DI to override the runtime and verify both JSON and SSE routes use PostgreSQL and reject foreign conversations.

### Task 6: Chunk-safe web SSE client

**Files:**

- Modify: `apps/web/src/lib/types.ts`
- Modify: `apps/web/src/lib/api-client.ts`
- Create: `apps/web/src/lib/sse-parser.ts`
- Test: `apps/web/src/lib/sse-parser.spec.ts`
- Modify: `apps/web/src/lib/api-client.spec.ts`

**Interfaces:**

- Produces `parseSseStream(stream, onEvent)` with carry-over across arbitrary chunks.
- Adds `WorkPilotApi.streamMessage(conversationId, input, handlers, signal?)`.

- [ ] Write failing parser tests where event names, data lines, UTF-8 text, and separators cross chunk boundaries.
- [ ] Implement streaming `TextDecoder` parsing, multiline data joining, final buffer handling, and typed JSON dispatch.
- [ ] Add failing client tests for POST URL/body/Accept header, non-OK JSON errors, SSE error events, and abort propagation.
- [ ] Implement `fetch`/`ReadableStream` streaming without `EventSource`; re-run focused web tests.

### Task 7: Real-time hook and UI states

**Files:**

- Modify: `apps/web/src/hooks/use-messages.ts`
- Modify: `apps/web/src/hooks/use-messages.spec.tsx`
- Modify: `apps/web/src/components/chat-panel.tsx`
- Modify: `apps/web/src/components/message-list.tsx`
- Modify: `apps/web/src/components/workpilot-shell.tsx`
- Modify: `apps/web/src/components/workpilot-shell.spec.tsx`
- Create: `apps/web/src/components/agent-activity.tsx`

**Interfaces:**

- `useMessages` additionally returns `agentActivity` derived only from backend events.
- Optimistic user/assistant entries are replaced by persisted messages from `completed`.

- [ ] Write failing hook tests for token accumulation, backend statuses/tool states, duplicate-submit prevention, completion replacement, error cleanup, refresh persistence, and abort on conversation change.
- [ ] Implement streamed send state with stable temporary IDs and immutable token updates.
- [ ] Write failing component tests for runtime label, analysis/tool status rendering, and disabled composer while streaming.
- [ ] Implement the compact activity panel and replace Day 1 Mock Agent copy with LangGraph runtime copy.
- [ ] Run the complete web test suite.

### Task 8: Documentation and full verification

**Files:**

- Modify: `AGENTS.md`
- Modify: `README.md`
- Modify: `docs/architecture.md`
- Modify: `docs/roadmap.md`

**Interfaces:**

- Documents exact LLM variables, SSE event contract, compatibility caveat, startup commands, and Day 2 boundaries.

- [ ] Update docs and `.env.example`; state explicitly that provider tool calling and structured output require manual compatibility verification.
- [ ] Run `pnpm lint` and fix every reported issue.
- [ ] Run `pnpm typecheck` and fix every reported issue.
- [ ] Run `pnpm test` and `pnpm test:e2e` against the existing PostgreSQL data without deleting the volume.
- [ ] Run `pnpm build` and `pnpm format:check`; fix all failures.
- [ ] If credentials are configured, manually exercise general chat, policy search, and travel budget via SSE; otherwise record the manual model run as not executed because credentials are absent.
- [ ] Inspect `git diff`, verify `.env` and secrets are untracked, and prepare the Day 2 delivery report.
