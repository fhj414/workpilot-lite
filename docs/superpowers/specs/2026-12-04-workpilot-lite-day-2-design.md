# WorkPilot Lite Day 2 Agent Runtime Design

## Scope

Day 2 replaces the deterministic `MockAgentService` with a real, single-agent LangGraph.js runtime. It adds intent routing, allowlisted local tools, PostgreSQL-backed conversation context, and a POST SSE transport while preserving all Day 1 ownership and persistence behavior.

It does not add multi-agent orchestration, RAG, MCP, checkpoints, HITL approval, real authentication, Redis, or external business writes.

## Architecture

```mermaid
flowchart TD
  START --> Router["intent_router"]
  Router --> Agent["agent"]
  Agent --> Guard{"tool calls?"}
  Guard -->|none| END
  Guard -->|policy allowlist| PolicyTools["policy_tools / ToolNode"]
  Guard -->|travel allowlist| TravelTools["travel_tools / ToolNode"]
  Guard -->|forbidden| BlockedTools["blocked_tools"]
  Guard -->|over 8 calls| ToolLimit["tool_limit"]
  PolicyTools --> Agent
  TravelTools --> Agent
  BlockedTools --> Agent
  ToolLimit --> END
```

The graph is explicit `StateGraph` code. `intent_router` uses structured output with a Zod enum and is tagged `nostream`. `agent` binds only the tools permitted for the state intent. A server-side guard validates every returned tool call before any `ToolNode` executes it.

`ConversationsService` remains the authorization and persistence boundary. It loads owned history, passes it plus exactly one new user message to `AgentRuntimeService`, then saves the user and final assistant messages in one Prisma transaction. JSON and SSE call the same execution path; SSE only supplies an event callback and abort signal.

## Runtime boundaries

- `LLMProviderService` is the only production constructor of `ChatOpenAI`.
- The provider requires `LLM_API_KEY` and `LLM_MODEL` when a run starts; API startup and health checks remain available without them.
- Optional `LLM_BASE_URL` targets OpenAI-compatible Chat Completions APIs. Compatibility with tool calling and structured output must be verified manually per provider.
- `LLM_TIMEOUT_MS` defaults to 30 seconds and `LLM_MAX_RETRIES` defaults to 2, capped at 3.
- Tests inject a fake provider and never make network requests.
- API keys, authorization headers, raw provider errors, and stacks are never emitted to clients.

## Agent state

The graph state extends LangGraph's message reducer and contains:

```ts
interface AgentState {
  messages: BaseMessage[];
  intent: 'policy_question' | 'travel_request' | 'general_chat';
  toolCallCount: number;
}
```

Messages preserve order and support `SystemMessage`, `HumanMessage`, `AIMessage`, and `ToolMessage`. The runtime prepends the trusted system prompt, trims database history to the newest 40 messages and a bounded character budget, and appends the new user message once. Tool messages remain graph-internal.

## Tools

- `search_company_policy({ query })` searches a fixed in-process travel-policy fixture and always identifies its result as simulated data.
- `calculate_travel_budget({ days, hotelDailyBudget, transportBudget, mealDailyBudget })` validates bounded non-negative values and returns deterministic component totals plus `totalBudget`.
- `prepare_travel_application({ destination, startDate, endDate, reason, estimatedBudget })` validates ISO dates, ordering, required text, and a non-negative budget, then returns a structured draft with `status: "draft"`. It performs no write or approval action.

Tool implementations expose Zod schemas and pure handlers for focused tests, then wrap them with LangChain's `tool()` API for `ToolNode` execution.

## Intent routing and tool policy

The router reads only the latest human message. It invokes a structured model with a trusted system instruction and passes user content as a `HumanMessage`, never interpolating it into the system prompt. Parse or classification failures return `general_chat`.

Allowed tool names are enforced twice: the agent receives only tools allowed for the intent, and the conditional edge checks returned `AIMessage.tool_calls` against the same registry before dispatching. General chat has no business tools. Eight total tool calls are allowed per run.

## Streaming contract

`POST /api/v1/conversations/:id/messages/stream` returns `text/event-stream` and emits:

- `run_started`: `{ runId }`
- `agent_status`: `{ node, message }`
- `tool_started`: `{ name, label }`
- `tool_completed`: `{ name, label }`
- `token`: `{ content }`
- `completed`: `{ userMessage, assistantMessage, intent, toolCallCount }`
- `error`: `{ code, message }`

Events use JSON `data` fields and blank-line framing. The web parser carries incomplete lines and event blocks across arbitrary `ReadableStream` chunks. The request's abort signal is passed to graph/model execution; a disconnected client is not sent further events.

Only final assistant-node text is forwarded as `token` events. Router structured output and intermediate tool-request messages are filtered out by node metadata and tool-call presence.

## Error handling

- Missing LLM configuration produces a clear service-unavailable error for JSON and a sanitized `CONFIGURATION_ERROR` SSE event.
- Tool validation errors become tool failures visible to the model; no external action is attempted.
- Forbidden tool calls are converted to corresponding `ToolMessage` errors and loop back to the agent without executing a tool.
- Tool-call overflow produces a truthful assistant message and ends the graph.
- Provider/network errors are retried only by the OpenAI SDK's bounded retry policy. Client-facing errors do not include provider response bodies or stacks.

## Testing

Unit tests cover environment parsing, missing model configuration, intent routing fallback and classification, each tool's validation and output, graph conversation and tool loops, allowlist enforcement, context conversion, SSE framing/parsing, and front-end streamed state updates. Existing PostgreSQL E2E tests continue to verify ownership and persistence, with the runtime replaced by a deterministic fake. No test calls a real model.

Manual model verification is run only if non-empty LLM credentials are already configured. Otherwise it is reported as not run, never as passed.

