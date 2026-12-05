import { Logger, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AgentRuntimeService } from '../src/agent/agent-runtime.service.js';
import type { AgentRuntimeInput } from '../src/agent/agent-runtime.types.js';
import { AppModule } from '../src/app.module.js';
import { configureApplication } from '../src/bootstrap.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { resetDatabase } from './setup.js';

const unknownConversationId = '2ab15720-4550-4785-8690-a2ce4e13ac58';
const conversationSchema = z.object({
  id: z.uuid(),
  tenantId: z.string(),
  userId: z.string(),
  title: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
const messageSchema = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string(),
  createdAt: z.string(),
});
const exchangeSchema = z.object({
  userMessage: messageSchema,
  assistantMessage: messageSchema,
});

function parseJson(text: string): unknown {
  return JSON.parse(text) as unknown;
}

describe('WorkPilot API', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Server;
  const runAgent = vi.fn(async (input: AgentRuntimeInput) => {
    await input.onEvent?.({ type: 'run_started', runId: 'e2e-run' });
    await input.onEvent?.({
      type: 'agent_status',
      node: 'agent',
      message: '正在整理回答',
    });
    const content = `E2E Agent 已收到：“${input.content}”`;
    await input.onEvent?.({ type: 'token', content });
    return { content, intent: 'general_chat' as const, toolCallCount: 0 };
  });

  beforeAll(async () => {
    Logger.overrideLogger(false);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AgentRuntimeService)
      .useValue({ run: runAgent })
      .compile();
    app = configureApplication(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;
  });

  beforeEach(async () => {
    runAgent.mockClear();
    await resetDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports database readiness', async () => {
    const response = await request(server).get('/api/v1/health').expect(200);

    expect(parseJson(response.text)).toEqual({ status: 'ok', database: 'up' });
  });

  it('persists a conversation and both sides of an agent runtime exchange', async () => {
    const created = await request(server)
      .post('/api/v1/conversations')
      .send({ title: '项目规划' })
      .expect(201);
    const createdBody = conversationSchema.parse(parseJson(created.text));

    expect(createdBody).toMatchObject({
      tenantId: 'demo-tenant',
      userId: 'demo-user',
      title: '项目规划',
    });

    const listed = await request(server).get('/api/v1/conversations').expect(200);
    const listedBody = z.array(conversationSchema).parse(parseJson(listed.text));
    expect(listedBody).toHaveLength(1);
    expect(listedBody[0]?.id).toBe(createdBody.id);

    const exchange = await request(server)
      .post(`/api/v1/conversations/${createdBody.id}/messages`)
      .send({ content: '总结本周工作' })
      .expect(201);
    const exchangeBody = exchangeSchema.parse(parseJson(exchange.text));

    expect(exchangeBody.userMessage).toMatchObject({ role: 'user', content: '总结本周工作' });
    expect(exchangeBody.assistantMessage).toMatchObject({ role: 'assistant' });
    expect(exchangeBody.assistantMessage.content).toContain('总结本周工作');

    const history = await request(server)
      .get(`/api/v1/conversations/${createdBody.id}/messages`)
      .expect(200);
    const historyBody = z.array(messageSchema).parse(parseJson(history.text));
    expect(historyBody.map((message) => message.role)).toEqual(['user', 'assistant']);

    const persisted = await prisma.message.findMany({
      where: { conversationId: createdBody.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(persisted).toHaveLength(2);
    expect(persisted.map((message) => message.role)).toEqual(['user', 'assistant']);
  });

  it('streams named SSE events and persists the completed exchange', async () => {
    const created = await request(server).post('/api/v1/conversations').send({}).expect(201);
    const conversation = conversationSchema.parse(parseJson(created.text));

    const response = await request(server)
      .post(`/api/v1/conversations/${conversation.id}/messages/stream`)
      .set('Accept', 'text/event-stream')
      .send({ content: '流式测试' })
      .expect(200)
      .expect('Content-Type', /text\/event-stream/);

    expect(response.text).toContain('event: run_started');
    expect(response.text).toContain('event: agent_status');
    expect(response.text).toContain('event: token');
    expect(response.text).toContain('event: completed');
    expect(response.text).not.toContain('LLM_API_KEY');

    const persisted = await prisma.message.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(persisted.map(({ content }) => content)).toEqual([
      '流式测试',
      'E2E Agent 已收到：“流式测试”',
    ]);
  });

  it('rejects empty messages and client-provided ownership', async () => {
    const created = await request(server).post('/api/v1/conversations').send({}).expect(201);
    const createdBody = conversationSchema.parse(parseJson(created.text));

    await request(server)
      .post(`/api/v1/conversations/${createdBody.id}/messages`)
      .send({ content: '   ' })
      .expect(400);

    await request(server).post('/api/v1/conversations').send({ tenantId: 'attacker' }).expect(400);
  });

  it('hides missing and foreign conversations behind the same 404 response', async () => {
    const foreign = await prisma.conversation.create({
      data: {
        tenantId: 'other-tenant',
        userId: 'other-user',
        title: '不可见会话',
      },
    });

    await request(server)
      .get(`/api/v1/conversations/${unknownConversationId}/messages`)
      .expect(404);
    await request(server).get(`/api/v1/conversations/${foreign.id}/messages`).expect(404);

    await request(server)
      .post(`/api/v1/conversations/${unknownConversationId}/messages/stream`)
      .send({ content: '不可访问' })
      .expect(404)
      .expect('Content-Type', /json/);
    await request(server)
      .post(`/api/v1/conversations/${foreign.id}/messages/stream`)
      .send({ content: '不可访问' })
      .expect(404)
      .expect('Content-Type', /json/);
  });

  it('rejects malformed conversation ids before querying persistence', async () => {
    await request(server).get('/api/v1/conversations/not-a-uuid/messages').expect(400);
  });
});
