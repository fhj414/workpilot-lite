import { Logger, type INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApplication } from '../src/bootstrap.js';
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

  beforeAll(async () => {
    Logger.overrideLogger(false);
    app = await createApplication();
    await app.init();
    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports database readiness', async () => {
    const response = await request(server).get('/api/v1/health').expect(200);

    expect(parseJson(response.text)).toEqual({ status: 'ok', database: 'up' });
  });

  it('persists a conversation and both sides of a mock agent exchange', async () => {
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
    expect(historyBody.map((message) => message.role)).toEqual([
      'user',
      'assistant',
    ]);

    const persisted = await prisma.message.findMany({
      where: { conversationId: createdBody.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(persisted).toHaveLength(2);
    expect(persisted.map((message) => message.role)).toEqual(['user', 'assistant']);
  });

  it('rejects empty messages and client-provided ownership', async () => {
    const created = await request(server)
      .post('/api/v1/conversations')
      .send({})
      .expect(201);
    const createdBody = conversationSchema.parse(parseJson(created.text));

    await request(server)
      .post(`/api/v1/conversations/${createdBody.id}/messages`)
      .send({ content: '   ' })
      .expect(400);

    await request(server)
      .post('/api/v1/conversations')
      .send({ tenantId: 'attacker' })
      .expect(400);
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
    await request(server)
      .get(`/api/v1/conversations/${foreign.id}/messages`)
      .expect(404);
  });

  it('rejects malformed conversation ids before querying persistence', async () => {
    await request(server).get('/api/v1/conversations/not-a-uuid/messages').expect(400);
  });
});
