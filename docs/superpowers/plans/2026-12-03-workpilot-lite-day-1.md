# WorkPilot Lite Day 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a runnable, persistent Day 1 enterprise chat workspace backed by PostgreSQL, with a NestJS API, Next.js UI, and replaceable mock-agent boundary.

**Architecture:** A pnpm workspace contains independently buildable web and API applications. NestJS owns identity, validation, persistence, and the mock-agent transaction; Next.js owns presentation and HTTP state. PostgreSQL is the only state store and Prisma migrations own application tables.

**Tech Stack:** Node.js 24 LTS, pnpm 12, Next.js 16.2, React 19, NestJS 12, TypeScript 6, Prisma 7, PostgreSQL 18 with pgvector 0.8.7, Zod 4, Tailwind CSS 4, ESLint 9, Prettier, Vitest, Testing Library, Supertest.

**Spec:** `docs/superpowers/specs/2026-12-03-workpilot-lite-day-1-design.md`

## Global Constraints

- Use Node.js 24 LTS and pnpm 12 for final verification. This is the newest LTS runtime supported by stable Prisma 7; Node.js 26 would require the prohibited Prisma 8 release candidate.
- Use stable package releases only; no canary, beta, or release-candidate packages.
- Use Prisma 7; Prisma 8 is not generally available.
- Pin PostgreSQL to `pgvector/pgvector:0.8.7-pg18-trixie`.
- Do not add LLM providers, LangGraph, MCP, RAG, Redis, real login, RBAC administration, or multi-agent features.
- Never accept `tenantId` or `userId` from the frontend as ownership authority.
- Never fall back to an in-memory database.
- Keep secrets in ignored local environment files; committed examples contain variable names and descriptive placeholders only.
- Use red-green-refactor for behavior-bearing implementation.

---

### Task 1: Workspace and Tooling Foundation

**Files:**

- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `.npmrc`
- Create: `.nvmrc`
- Create: `.gitignore`
- Create: `.prettierrc.json`
- Create: `.prettierignore`
- Create: `.env.example`
- Create: `AGENTS.md`
- Create: `apps/api/package.json`
- Create: `apps/api/tsconfig.json`
- Create: `apps/api/tsconfig.build.json`
- Create: `apps/api/nest-cli.json`
- Create: `apps/api/eslint.config.mjs`
- Create: `apps/api/vitest.config.ts`
- Create: `apps/web/package.json`
- Create: `apps/web/tsconfig.json`
- Create: `apps/web/next.config.ts`
- Create: `apps/web/postcss.config.mjs`
- Create: `apps/web/eslint.config.mjs`
- Create: `apps/web/vitest.config.ts`
- Create: `apps/web/vitest.setup.ts`

**Interfaces:**

- Consumes: Node.js 24 LTS and pnpm 12.
- Produces: root commands `dev`, `build`, `lint`, `typecheck`, `test`, `format`, `db:up`, `db:down`, `db:migrate`, and `db:generate`; workspace packages `@workpilot/api` and `@workpilot/web`.

- [x] **Step 1: Activate the required runtime and pin pnpm**

Run:

```bash
source "$NVM_DIR/nvm.sh"
nvm install 24
nvm use 24
corepack enable
corepack prepare pnpm@12 --activate
node --version
pnpm --version
```

Expected: Node reports `v24.x.x`; pnpm reports `12.x.x`.

- [x] **Step 2: Create the workspace manifests and shared configuration**

Use a private root manifest with `packageManager: "pnpm@12.26.0"`, `engines.node: ">=24 <25"`, and scripts that delegate through `pnpm -r`. Configure `pnpm-workspace.yaml` with `apps/*`. Set `.nvmrc` to `24` and `engine-strict=true` in `.npmrc`.

Root database scripts must use the explicit Compose file and environment file:

```json
{
  "db:up": "docker compose --env-file .env -f infra/docker-compose.yml up -d",
  "db:down": "docker compose --env-file .env -f infra/docker-compose.yml down",
  "db:migrate": "pnpm --filter @workpilot/api prisma:migrate",
  "db:generate": "pnpm --filter @workpilot/api prisma:generate"
}
```

- [x] **Step 3: Add package manifests and strict compiler/linter/test configuration**

The API uses ESM, NestJS 12, Prisma 7, `@prisma/adapter-pg`, `pg`, Zod 4, Vitest, and Supertest. The web app uses Next.js 16.2, React 19, Tailwind 4, ESLint 9, Vitest, jsdom, and Testing Library. Set `strict: true`, `noUncheckedIndexedAccess: true`, and `exactOptionalPropertyTypes: true` in both TypeScript configurations.

- [x] **Step 4: Install exact stable dependencies**

Run:

```bash
pnpm install
pnpm list -r --depth 0
```

Expected: installation succeeds without prerelease versions. Inspect the output and lockfile for `alpha`, `beta`, `canary`, or `rc` package versions and replace any direct dependency that resolves to one.

- [x] **Step 5: Commit the foundation**

```bash
git add package.json pnpm-workspace.yaml .npmrc .nvmrc .gitignore .prettierrc.json .prettierignore .env.example AGENTS.md apps
git commit -m "chore: initialize pnpm workspace"
```

---

### Task 2: PostgreSQL, pgvector, and Prisma Migration

**Files:**

- Create: `infra/docker-compose.yml`
- Create: `infra/init.sql`
- Create: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma.config.ts`
- Create: `apps/api/src/database/prisma.service.ts`
- Create: `apps/api/src/database/database.module.ts`
- Create: `apps/api/prisma/migrations/20261203000000_init/migration.sql`
- Generate: `apps/api/src/generated/prisma/**`

**Interfaces:**

- Consumes: `DATABASE_URL`, `POSTGRES_DB`, `POSTGRES_USER`, and `POSTGRES_PASSWORD` from the ignored `.env`.
- Produces: injectable `PrismaService`; Prisma models `Conversation` and `Message`; enum `MessageRole`.

- [x] **Step 1: Define the database container and extension initializer**

Create a Compose service named `postgres` with image `pgvector/pgvector:0.8.7-pg18-trixie`, port `5432:5432`, a named volume, required environment interpolation, an init mount for `infra/init.sql`, and this health check:

```yaml
healthcheck:
  test: ['CMD-SHELL', 'pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}']
  interval: 5s
  timeout: 5s
  retries: 10
```

`infra/init.sql` contains only:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

- [x] **Step 2: Define the Prisma schema**

Use UUID string ids, timestamps, `onDelete: Cascade`, and these indexes:

```prisma
enum MessageRole {
  user
  assistant
  system
}

model Conversation {
  id        String    @id @default(uuid()) @db.Uuid
  tenantId  String
  userId    String
  title     String
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt
  messages  Message[]

  @@index([tenantId, userId, updatedAt])
}

model Message {
  id             String       @id @default(uuid()) @db.Uuid
  conversationId String       @db.Uuid
  role           MessageRole
  content        String
  createdAt      DateTime     @default(now())
  conversation   Conversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)

  @@index([conversationId, createdAt])
}
```

- [x] **Step 3: Create local credentials without committing them**

Copy `.env.example` to `.env`, replace descriptive placeholders with a locally generated password, and form `DATABASE_URL` from the same values. Confirm `.env` is ignored with:

```bash
git check-ignore .env
```

Expected: `.env` is printed.

- [x] **Step 4: Start PostgreSQL and verify pgvector**

Run:

```bash
pnpm db:up
docker compose --env-file .env -f infra/docker-compose.yml ps
docker compose --env-file .env -f infra/docker-compose.yml exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT extversion FROM pg_extension WHERE extname = '\''vector'\'';"'
```

Expected: the service is healthy and the query returns `0.8.7`.

- [x] **Step 5: Create and execute the first Prisma migration**

Create `apps/api/prisma/migrations/20261203000000_init/migration.sql` with the PostgreSQL enum, both tables, both composite indexes, and the cascading foreign key represented by the Prisma schema. Then run:

Run:

```bash
pnpm --filter @workpilot/api prisma generate
pnpm --filter @workpilot/api prisma migrate deploy
pnpm --filter @workpilot/api prisma migrate status
```

Expected: a checked-in migration is created, applied, and reported up to date.

- [x] **Step 6: Implement Prisma lifecycle integration**

Construct `PrismaClient` with `PrismaPg` and the validated `DATABASE_URL`; implement `OnModuleInit` and `OnModuleDestroy` to connect and disconnect. Export it from a global `DatabaseModule`.

- [x] **Step 7: Commit database infrastructure**

```bash
git add infra apps/api/prisma apps/api/prisma.config.ts apps/api/src/database apps/api/src/generated
git commit -m "feat(api): add PostgreSQL schema and Prisma migration"
```

---

### Task 3: API Bootstrap, Identity, Validation, Errors, and Health

**Files:**

- Create: `apps/api/src/main.ts`
- Create: `apps/api/src/bootstrap.ts`
- Create: `apps/api/src/app.module.ts`
- Create: `apps/api/src/config/environment.ts`
- Create: `apps/api/src/config/environment.spec.ts`
- Create: `apps/api/src/common/http-exception.filter.ts`
- Create: `apps/api/src/common/http-exception.filter.spec.ts`
- Create: `apps/api/src/identity/demo-identity.provider.ts`
- Create: `apps/api/src/identity/demo-identity.provider.spec.ts`
- Create: `apps/api/src/identity/identity.module.ts`
- Create: `apps/api/src/health/health.controller.ts`
- Create: `apps/api/src/health/health.service.ts`
- Create: `apps/api/src/health/health.service.spec.ts`
- Create: `apps/api/src/health/health.module.ts`

**Interfaces:**

- Consumes: `PrismaService`, `API_PORT`, `WEB_ORIGIN`, `DEMO_TENANT_ID`, and `DEMO_USER_ID`.
- Produces: `createApplication(): Promise<INestApplication>`; `DemoIdentityProvider.getIdentity(): DemoIdentity`; `HealthService.check(): Promise<{status: "ok"; database: "up"}>`.

- [x] **Step 1: Write failing environment and identity tests**

Test that missing `DATABASE_URL` is rejected, invalid origins are rejected, and the provider returns only the configured server identity:

```ts
expect(() => parseEnvironment({ WEB_ORIGIN: 'not-a-url' })).toThrow();
expect(provider.getIdentity()).toEqual({ tenantId: 'demo-tenant', userId: 'demo-user' });
```

Run `pnpm --filter @workpilot/api test -- environment.spec.ts demo-identity.provider.spec.ts` and confirm failure because the modules do not exist.

- [x] **Step 2: Implement environment parsing and demo identity**

Use a strict Zod schema. `DemoIdentityProvider` reads the validated configuration through Nest Config and contains a source comment stating that it is a Day 1 development identity, not authentication, and is replaced by real authentication on Day 4.

- [x] **Step 3: Verify the environment and identity tests pass**

Run the same targeted test command. Expected: both files pass.

- [x] **Step 4: Write the failing exception-filter test**

Given a `BadRequestException("Invalid input")`, assert the filter emits:

```ts
{
  statusCode: 400,
  code: "BAD_REQUEST",
  message: "Invalid input",
  path: "/api/v1/example",
  timestamp: expect.any(String)
}
```

Also assert an unexpected `Error` is logged and returned as status 500 with a generic message.

- [x] **Step 5: Implement and verify the global exception filter**

Normalize Nest exceptions without leaking stack traces. Run the targeted filter test and confirm it passes.

- [x] **Step 6: Write the failing health service tests**

Assert `$queryRaw` success returns `{ status: "ok", database: "up" }`; assert a rejected query causes `ServiceUnavailableException`.

- [x] **Step 7: Implement health service and API bootstrap**

`createApplication` registers `/api/v1`, exact-origin CORS, `StandardSchemaValidationPipe`, and the exception filter. `main.ts` calls it and listens on the configured port. Health runs `SELECT 1` through Prisma.

- [x] **Step 8: Run targeted tests and commit**

```bash
pnpm --filter @workpilot/api test -- environment.spec.ts demo-identity.provider.spec.ts http-exception.filter.spec.ts health.service.spec.ts
git add apps/api/src
git commit -m "feat(api): add secure bootstrap and database health check"
```

Expected: all targeted tests pass.

---

### Task 4: Persistent Conversation and Message API

**Files:**

- Create: `apps/api/src/agent/mock-agent.service.ts`
- Create: `apps/api/src/agent/mock-agent.service.spec.ts`
- Create: `apps/api/src/agent/agent.module.ts`
- Create: `apps/api/src/conversations/conversation.schemas.ts`
- Create: `apps/api/src/conversations/conversation.schemas.spec.ts`
- Create: `apps/api/src/conversations/conversations.service.ts`
- Create: `apps/api/src/conversations/conversations.service.spec.ts`
- Create: `apps/api/src/conversations/conversations.controller.ts`
- Create: `apps/api/src/conversations/conversations.module.ts`
- Modify: `apps/api/src/app.module.ts`

**Interfaces:**

- Consumes: `PrismaService`, `DemoIdentityProvider`, Zod schemas, and `MockAgentService`.
- Produces: `ConversationsService.list`, `create`, `listMessages`, and `createMessage`; four required `/conversations` routes.

- [x] **Step 1: Write and verify failing schema tests**

Cover trimmed valid titles/content, empty values, content over 8,000 characters, invalid UUIDs, and unknown keys. Example:

```ts
expect(createMessageSchema.parse({ content: '  hello  ' })).toEqual({ content: 'hello' });
expect(() => createMessageSchema.parse({ content: '   ' })).toThrow();
expect(() => createMessageSchema.parse({ content: 'hello', tenantId: 'attacker' })).toThrow();
```

Run the targeted spec and confirm it fails because schemas are absent.

- [x] **Step 2: Implement strict Zod schemas and verify green**

Use `.strict()`, trim strings, bound titles at 120 characters and messages at 8,000 characters. Run the targeted schema test.

- [x] **Step 3: Write and verify the failing mock-agent test**

Assert `generateReply("hello")` returns a deterministic non-empty reply that acknowledges Day 1 mock behavior. Then implement only that method and rerun the test.

- [x] **Step 4: Write failing conversation service tests**

Assert:

- list filters by both current tenant and user and sorts by `updatedAt desc`;
- create ignores any client ownership fields because the method accepts only `{ title?: string }` plus server identity;
- listMessages first checks the owned conversation, returns 404 when absent, and sorts messages chronologically;
- createMessage checks ownership and performs the two message creates plus conversation update in one `$transaction`;
- the returned value is `{ userMessage, assistantMessage }`.

Run the service spec and confirm the expected missing-implementation failures.

- [x] **Step 5: Implement the minimal conversation service**

Use this ownership predicate for every lookup:

```ts
{ id: conversationId, tenantId: identity.tenantId, userId: identity.userId }
```

Use `"新会话"` as the default title. Generate the mock reply, then write both messages and update the conversation timestamp inside one Prisma transaction.

- [x] **Step 6: Verify service tests and refactor names only while green**

Run `pnpm --filter @workpilot/api test -- conversations.service.spec.ts mock-agent.service.spec.ts` and confirm all tests pass.

- [x] **Step 7: Implement controllers with Nest 12 Standard Schema metadata**

Use `@Body({ schema: createConversationSchema })`, `@Body({ schema: createMessageSchema })`, and `@Param("id", { schema: conversationIdSchema })`. Do not expose ownership parameters in any controller method.

- [x] **Step 8: Run API unit tests and commit**

```bash
pnpm --filter @workpilot/api test
git add apps/api/src
git commit -m "feat(api): persist conversations and mock agent replies"
```

Expected: all API unit tests pass.

---

### Task 5: Real PostgreSQL API Integration Tests

**Files:**

- Create: `apps/api/test/setup.ts`
- Create: `apps/api/test/api.e2e-spec.ts`
- Create: `apps/api/vitest.e2e.config.ts`
- Modify: `apps/api/package.json`

**Interfaces:**

- Consumes: running Docker PostgreSQL, applied Prisma migration, `createApplication`.
- Produces: `test:e2e` command proving HTTP validation, ownership, transaction persistence, and database health against PostgreSQL.

- [x] **Step 1: Write the failing end-to-end test**

Use Supertest against the in-process Nest application. Before each test, delete messages then conversations through Prisma. Cover:

```text
GET  /api/v1/health                              -> 200
POST /api/v1/conversations                       -> 201
GET  /api/v1/conversations                       -> created row
POST /api/v1/conversations/:id/messages          -> user + assistant rows
GET  /api/v1/conversations/:id/messages           -> same persisted rows
POST empty or ownership-bearing request bodies   -> 400
GET  unknown conversation messages               -> 404
```

Run `pnpm --filter @workpilot/api test:e2e` and confirm at least one assertion fails before controller wiring is complete.

- [x] **Step 2: Make the smallest API wiring corrections needed for green**

Only adjust module imports, status codes, validation metadata, and response serialization required by the failing behavior. Do not add endpoints.

- [x] **Step 3: Prove persistence at the database boundary**

After the message POST, query Prisma directly and assert two database rows with roles `user` and `assistant` exist for the created conversation.

- [x] **Step 4: Run integration tests twice**

```bash
pnpm --filter @workpilot/api test:e2e
pnpm --filter @workpilot/api test:e2e
```

Expected: both clean runs pass, proving cleanup and repeatability.

- [x] **Step 5: Commit integration tests**

```bash
git add apps/api/test apps/api/vitest.e2e.config.ts apps/api/package.json apps/api/src
git commit -m "test(api): verify persistent conversation workflow"
```

---

### Task 6: Web API Client and State Hooks

**Files:**

- Create: `apps/web/src/lib/types.ts`
- Create: `apps/web/src/lib/api-client.ts`
- Create: `apps/web/src/lib/api-client.spec.ts`
- Create: `apps/web/src/hooks/use-conversations.ts`
- Create: `apps/web/src/hooks/use-messages.ts`
- Create: `apps/web/src/hooks/use-conversations.spec.tsx`
- Create: `apps/web/src/hooks/use-messages.spec.tsx`

**Interfaces:**

- Consumes: `NEXT_PUBLIC_API_BASE_URL` and the five API routes.
- Produces: typed `apiClient`; `useConversations()` state/actions; `useMessages(conversationId)` state/actions.

- [x] **Step 1: Write the failing API client tests**

Assert URL composition, JSON parsing, empty-body handling, and conversion of the backend error envelope into `ApiError`. Include a network-failure assertion that yields a readable Chinese fallback message.

- [x] **Step 2: Implement the typed API client and verify green**

Expose:

```ts
listConversations(): Promise<Conversation[]>
createConversation(input?: { title?: string }): Promise<Conversation>
listMessages(conversationId: string): Promise<Message[]>
createMessage(conversationId: string, input: { content: string }): Promise<CreateMessageResult>
```

Run the targeted client test and confirm it passes.

- [x] **Step 3: Write failing hook tests**

For conversations, assert initial loading, successful list, creation and newest-first insertion, refresh, and surfaced errors. For messages, assert selection loads history, selection changes reset stale rows, empty content is rejected locally, pending send blocks a second call, success appends both server rows, failure preserves the provided draft contract, and errors are visible.

- [x] **Step 4: Implement minimal hooks and verify green**

Use React state and callbacks only; do not add a remote-state library on Day 1. Guard against stale selection responses with an effect cancellation flag.

- [x] **Step 5: Commit web data layer**

```bash
pnpm --filter @workpilot/web test -- api-client.spec.ts use-conversations.spec.tsx use-messages.spec.tsx
git add apps/web/src/lib apps/web/src/hooks
git commit -m "feat(web): add typed conversation data layer"
```

Expected: all targeted web data tests pass.

---

### Task 7: Enterprise Chat Interface and Interaction Tests

**Files:**

- Create: `apps/web/src/app/layout.tsx`
- Create: `apps/web/src/app/page.tsx`
- Create: `apps/web/src/app/globals.css`
- Create: `apps/web/src/components/workpilot-shell.tsx`
- Create: `apps/web/src/components/sidebar.tsx`
- Create: `apps/web/src/components/conversation-list.tsx`
- Create: `apps/web/src/components/chat-panel.tsx`
- Create: `apps/web/src/components/message-list.tsx`
- Create: `apps/web/src/components/message-bubble.tsx`
- Create: `apps/web/src/components/message-composer.tsx`
- Create: `apps/web/src/components/workpilot-shell.spec.tsx`
- Create: `apps/web/public/workpilot-mark.svg`

**Interfaces:**

- Consumes: `useConversations`, `useMessages`, and typed entities.
- Produces: responsive Day 1 workspace at `/` with create/select/send/loading/error behavior.

- [x] **Step 1: Write failing shell interaction tests**

Mock only the HTTP client boundary. Verify:

- history loads on render;
- welcome state appears without selection;
- clicking history loads and displays messages;
- new conversation becomes selected;
- user and assistant messages use distinct accessible labels;
- whitespace-only submit does not call the API;
- pending submission disables the composer and send button;
- successful send renders both returned messages;
- failed send shows an alert and leaves the draft in the textbox.

Run the targeted test and confirm missing-component failures.

- [x] **Step 2: Implement semantic components with focused responsibilities**

Keep selected conversation state in `WorkPilotShell`. Keep draft state in `MessageComposer`. Pass `onSend(content): Promise<boolean>` so the composer clears only when the hook reports success.

- [x] **Step 3: Implement Tailwind 4 styling and responsive behavior**

Use CSS theme tokens for navy/slate surfaces, an indigo primary action, neutral message surfaces, clear focus rings, and a mobile layout that stacks the sidebar above the workspace. Avoid animation that delays interaction.

- [x] **Step 4: Verify interactions and accessibility states**

Run:

```bash
pnpm --filter @workpilot/web test -- workpilot-shell.spec.tsx
pnpm --filter @workpilot/web typecheck
```

Expected: the interaction test passes and TypeScript reports no errors.

- [x] **Step 5: Commit the interface**

```bash
git add apps/web/src apps/web/public
git commit -m "feat(web): build persistent enterprise chat workspace"
```

---

### Task 8: Documentation, Full Verification, and Runtime Smoke Test

**Files:**

- Create: `docs/architecture.md`
- Create: `docs/roadmap.md`
- Create: `README.md`
- Modify: `.env.example`
- Modify: project files only when fresh verification exposes a defect.

**Interfaces:**

- Consumes: completed project and actual command output.
- Produces: reproducible setup instructions and an evidence-backed completion report.

- [x] **Step 1: Write architecture and roadmap documentation**

Document the browser-to-API-to-Prisma flow, server-owned demo identity, transaction boundary, MockAgent replacement seam, and explicit Day 1 exclusions. Roadmap places LangGraph integration after the persistent baseline and real authentication/RBAC on Day 4.

- [x] **Step 2: Write the operational README**

Include prerequisites, Node/pnpm activation, `.env` creation, database startup, migration, dev startup, API examples, verification commands, ports, container reset guidance, migration troubleshooting, and the explicit warning that demo identity is not authentication.

- [x] **Step 3: Run formatting and inspect the worktree**

```bash
pnpm format
git status --short
git diff --check
```

Expected: no whitespace errors; only intended files are changed.

- [x] **Step 4: Run the complete verification suite in the required order**

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Read every exit code and full summary. If any command fails, add or refine a failing regression test where behavior is involved, apply the minimal correction, and rerun the complete command rather than a partial substitute.

- [x] **Step 5: Smoke-test the running stack**

Start API and web, then verify:

```bash
curl --fail http://localhost:4000/api/v1/health
curl --fail http://localhost:3000
```

Use the browser to create a conversation, send a message, reload, and confirm both messages remain. Query PostgreSQL to confirm the same rows exist.

- [x] **Step 6: Check the requirement matrix**

Re-read the approved spec and verify every Day 1 endpoint, ownership rule, persistence requirement, port, environment setting, migration, test category, and documentation item against the implementation and command output.

- [x] **Step 7: Commit final documentation and verified corrections**

```bash
git add README.md docs .env.example
git commit -m "docs: add WorkPilot Lite operations guide"
git status --short --branch
```

Expected: the branch is clean after the final commit.
