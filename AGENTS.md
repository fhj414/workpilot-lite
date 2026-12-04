# WorkPilot Lite Agent Guide

## Day 1 boundaries

- Keep the implementation limited to the persistent mock-agent chat workflow.
- Do not add LLM providers, LangGraph, MCP, RAG, Redis, real authentication, or RBAC administration.
- Ownership always comes from the server-side `DemoIdentityProvider`; never trust client ownership fields.
- PostgreSQL is the only application state store. Do not add an in-memory fallback.
- Use test-first development for behavior-bearing code and run the root verification commands before completion.

<!-- CODEGRAPH_START -->

## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->
