# WorkPilot Lite Agent Guide

## Day 2 boundaries

- Keep the implementation limited to the single-agent LangGraph runtime, local allowlisted tools, and streaming chat workflow.
- Do not add multi-agent orchestration, MCP, RAG, checkpoints, HITL submission, Redis, real authentication, or RBAC administration.
- Ownership always comes from the server-side `DemoIdentityProvider`; never trust client ownership fields.
- PostgreSQL is the only application state store. Do not add an in-memory fallback.
- Business tools are selected and allowlisted server-side. Never expose SQL, shell, arbitrary HTTP, or client-selected tool execution.
- Missing LLM configuration must fail clearly; never disguise a mock as a successful production model run.
- Use test-first development for behavior-bearing code and run the root verification commands before completion.

<!-- CODEGRAPH_START -->

## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->
