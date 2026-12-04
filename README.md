# WorkPilot Lite

WorkPilot Lite is a Day 2 enterprise AI collaboration workspace: a Next.js streaming chat UI backed by a NestJS API, an explicit LangGraph.js agent runtime, allowlisted local tools, and real PostgreSQL conversation persistence.

## Prerequisites

- Node.js 24 LTS
- pnpm 12
- Docker Desktop or Docker Engine with Compose
- ports 3000, 4000, and 5432 available

The repository pins the supported runtime in `.nvmrc` and the package manager in `package.json`. Prisma 7 supports Node.js 24; prerelease dependencies are intentionally excluded.

## Install and configure

```bash
nvm install
nvm use
corepack enable
corepack prepare pnpm@12.26.0 --activate
pnpm install
cp .env.example .env
```

Edit `.env` and replace `POSTGRES_PASSWORD` in both that variable and `DATABASE_URL` with the same local secret. Do not commit `.env`.

Configure the server-only model variables before sending chat messages:

```dotenv
LLM_API_KEY=your-server-side-key
LLM_BASE_URL=
LLM_MODEL=a-tool-calling-model
LLM_TIMEOUT_MS=30000
LLM_MAX_RETRIES=2
```

`LLM_BASE_URL` is optional and targets an OpenAI-compatible Chat Completions endpoint. The selected provider/model must actually support tool calling and structured output; compatibility is not assumed merely because ordinary chat completion works. Missing configuration returns a clear error and never falls back to the Day 1 mock.

If local port 5432 is already in use, set `POSTGRES_PORT=5433` and change the port in `DATABASE_URL` to `5433`. This changes only the host port; the container still listens on 5432.

## Start the database and migrate

```bash
pnpm db:up
pnpm db:generate
pnpm db:migrate
```

`db:up` starts the pinned `pgvector/pgvector:0.8.7-pg18-trixie` image and enables the vector extension through `infra/init.sql`. `db:migrate` applies the checked-in Prisma migration; it does not use schema push.

Check status when troubleshooting:

```bash
docker compose --env-file .env -f infra/docker-compose.yml ps
pnpm --filter @workpilot/api prisma:status
docker compose --env-file .env -f infra/docker-compose.yml logs postgres
```

If a migration fails, first verify that `DATABASE_URL`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, database name, and host port agree. Do not replace PostgreSQL with an in-memory database.

## Run locally

```bash
pnpm dev
```

- Web: <http://localhost:3000>
- API: <http://localhost:4000/api/v1>
- health: <http://localhost:4000/api/v1/health>

The Web and API both read configuration from the repository-root `.env`. Model credentials remain in the API process and must never use a `NEXT_PUBLIC_` name. Normal Docker restarts preserve conversations in the named volume.

## API

| Method | Route                                       | Purpose                                              |
| ------ | ------------------------------------------- | ---------------------------------------------------- |
| `GET`  | `/api/v1/health`                            | Verify API and database readiness                    |
| `GET`  | `/api/v1/conversations`                     | List the current demo identity's conversations       |
| `POST` | `/api/v1/conversations`                     | Create a conversation                                |
| `GET`  | `/api/v1/conversations/:id/messages`        | List messages for an owned conversation              |
| `POST` | `/api/v1/conversations/:id/messages`        | Run the Agent and return a persisted JSON exchange   |
| `POST` | `/api/v1/conversations/:id/messages/stream` | Run the same Agent with SSE tokens and status events |

Example:

```bash
curl --fail http://localhost:4000/api/v1/health

curl --fail -X POST http://localhost:4000/api/v1/conversations \
  -H 'Content-Type: application/json' \
  -d '{"title":"项目周报"}'

curl --fail -X POST http://localhost:4000/api/v1/conversations/CONVERSATION_ID/messages \
  -H 'Content-Type: application/json' \
  -d '{"content":"请总结本周工作"}'

curl -N -X POST http://localhost:4000/api/v1/conversations/CONVERSATION_ID/messages/stream \
  -H 'Accept: text/event-stream' \
  -H 'Content-Type: application/json' \
  -d '{"content":"查询模拟住宿制度并计算三天差旅预算"}'
```

The stream emits `run_started`, `agent_status`, `tool_started`, `tool_completed`, `token`, `completed`, and sanitized `error` events. Only the final user and assistant messages are persisted; internal `ToolMessage`s remain inside the current graph run.

`tenantId` and `userId` are never accepted from the client as ownership authority.

> **Development identity warning:** `DemoIdentityProvider` is not login or authentication. It supplies one fixed server-side identity for local Day 2 development only and is scheduled for replacement with real authentication and RBAC on Day 4.

## Verification

Start PostgreSQL and apply migrations before running verification. E2E tests deliberately refuse to clear a database unless its name ends with `_test`:

```bash
pnpm lint
pnpm typecheck
pnpm build

# Unit and Web tests
pnpm --filter @workpilot/api test:unit
pnpm --filter @workpilot/web test

# E2E: create workpilot_test once, migrate it, then run with the isolated URL
docker compose --env-file .env -f infra/docker-compose.yml exec postgres \
  createdb -U workpilot workpilot_test
DATABASE_URL="$TEST_DATABASE_URL" pnpm --filter @workpilot/api prisma:migrate
DATABASE_URL="$TEST_DATABASE_URL" pnpm test
```

If `workpilot_test` already exists, `createdb` reports that fact and can be skipped. Never point E2E at `workpilot`; the test guard will stop before deletion.

`pnpm test` includes API unit tests, Web component/hook tests, and API integration tests against PostgreSQL. Run narrower suites with:

```bash
pnpm --filter @workpilot/api test:unit
pnpm test:e2e
pnpm --filter @workpilot/web test
```

## Database lifecycle

Stop containers without deleting data:

```bash
pnpm db:down
```

For an intentional clean reset only, remove the Compose volume and then recreate and migrate:

```bash
docker compose --env-file .env -f infra/docker-compose.yml down --volumes
pnpm db:up
pnpm db:migrate
```

The `--volumes` command permanently deletes all local WorkPilot database data. It is not required for normal development.

## Project layout

```text
apps/
  api/    NestJS, LangGraph, Zod, Prisma, tools, unit and PostgreSQL integration tests
  web/    Next.js App Router, React, Tailwind CSS, streaming hooks and UI tests
infra/    Docker Compose and pgvector initialization
docs/     Architecture, roadmap, approved design, and implementation plan
```

See [architecture](docs/architecture.md) for boundaries and data flow, and [roadmap](docs/roadmap.md) for the staged path toward LangGraph, tools, RAG, real identity, observability, and evaluation.
