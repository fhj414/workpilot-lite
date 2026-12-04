import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AgentRuntimeService } from '../agent/agent-runtime.service.js';
import type { PrismaService } from '../database/prisma.service.js';
import type { DemoIdentityProvider } from '../identity/demo-identity.provider.js';
import { ConversationsService } from './conversations.service.js';

const identity = { tenantId: 'demo-tenant', userId: 'demo-user' };
const conversationId = '7dfc58f1-ea6b-490f-9cb4-d029de4a996a';
const now = new Date('2026-12-03T10:00:00.000Z');

const conversation = {
  id: conversationId,
  ...identity,
  title: '新会话',
  createdAt: now,
  updatedAt: now,
};

const userMessage = {
  id: '4f331341-a27d-49ba-88dc-e25a7da7701f',
  conversationId,
  role: 'user' as const,
  content: 'hello',
  createdAt: now,
};

const assistantMessage = {
  id: '426b8436-8758-443a-9ea0-39659d5652c3',
  conversationId,
  role: 'assistant' as const,
  content: 'mock reply',
  createdAt: now,
};

function createIdentityProvider(): DemoIdentityProvider {
  return { getIdentity: () => identity } as DemoIdentityProvider;
}

function createAgentDouble() {
  const run = vi.fn().mockResolvedValue({
    content: 'mock reply',
    intent: 'general_chat',
    toolCallCount: 0,
  });
  return { service: { run } as unknown as AgentRuntimeService, run };
}

function createAgent(): AgentRuntimeService {
  return createAgentDouble().service;
}

describe('ConversationsService', () => {
  it('lists only conversations owned by the current server identity', async () => {
    const findMany = vi.fn().mockResolvedValue([conversation]);
    const prisma = { conversation: { findMany } } as unknown as PrismaService;
    const service = new ConversationsService(prisma, createIdentityProvider(), createAgent());

    await expect(service.list()).resolves.toEqual([conversation]);
    expect(findMany).toHaveBeenCalledWith({
      where: identity,
      orderBy: { updatedAt: 'desc' },
    });
  });

  it('creates conversations with ownership from the server identity', async () => {
    const create = vi.fn().mockResolvedValue({ ...conversation, title: 'Planning' });
    const prisma = { conversation: { create } } as unknown as PrismaService;
    const service = new ConversationsService(prisma, createIdentityProvider(), createAgent());

    await service.create({ title: 'Planning' });

    expect(create).toHaveBeenCalledWith({
      data: { ...identity, title: 'Planning' },
    });
  });

  it('uses a stable default title when the request omits one', async () => {
    const create = vi.fn().mockResolvedValue(conversation);
    const prisma = { conversation: { create } } as unknown as PrismaService;
    const service = new ConversationsService(prisma, createIdentityProvider(), createAgent());

    await service.create({});

    expect(create).toHaveBeenCalledWith({ data: { ...identity, title: '新会话' } });
  });

  it('rejects message history for a missing or foreign conversation', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const prisma = { conversation: { findFirst } } as unknown as PrismaService;
    const service = new ConversationsService(prisma, createIdentityProvider(), createAgent());

    await expect(service.listMessages(conversationId)).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: conversationId, ...identity },
    });
  });

  it('returns owned conversation messages in chronological order', async () => {
    const findMany = vi.fn().mockResolvedValue([userMessage, assistantMessage]);
    const prisma = {
      conversation: { findFirst: vi.fn().mockResolvedValue(conversation) },
      message: { findMany },
    } as unknown as PrismaService;
    const service = new ConversationsService(prisma, createIdentityProvider(), createAgent());

    await expect(service.listMessages(conversationId)).resolves.toEqual([
      userMessage,
      assistantMessage,
    ]);
    expect(findMany).toHaveBeenCalledWith({
      where: { conversationId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  });

  it('persists the user and assistant messages in one transaction', async () => {
    const messageCreate = vi
      .fn()
      .mockResolvedValueOnce(userMessage)
      .mockResolvedValueOnce(assistantMessage);
    const conversationUpdateMany = vi.fn(
      (input: {
        where: { id: string; tenantId: string; userId: string };
        data: { updatedAt: Date };
      }) => Promise.resolve({ count: input.where.id === conversationId ? 1 : 0 }),
    );
    const transactionClient = {
      message: { create: messageCreate },
      conversation: { updateMany: conversationUpdateMany },
    };
    const transaction = vi.fn((operation: (client: typeof transactionClient) => Promise<unknown>) =>
      operation(transactionClient),
    );
    const prisma = {
      conversation: { findFirst: vi.fn().mockResolvedValue(conversation) },
      message: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: transaction,
    } as unknown as PrismaService;
    const agent = createAgentDouble();
    const service = new ConversationsService(prisma, createIdentityProvider(), agent.service);

    await expect(service.createMessage(conversationId, { content: 'hello' })).resolves.toEqual({
      userMessage,
      assistantMessage,
    });
    expect(transaction).toHaveBeenCalledOnce();
    expect(agent.run).toHaveBeenCalledWith({ history: [], content: 'hello' });
    expect(messageCreate).toHaveBeenNthCalledWith(1, {
      data: { conversationId, role: 'user', content: 'hello' },
    });
    expect(messageCreate).toHaveBeenNthCalledWith(2, {
      data: { conversationId, role: 'assistant', content: 'mock reply' },
    });
    const updateInput = conversationUpdateMany.mock.calls[0]?.[0];
    expect(updateInput?.where).toEqual({ id: conversationId, ...identity });
    expect(updateInput?.data.updatedAt).toBeInstanceOf(Date);
  });

  it('loads owned PostgreSQL history once and passes it to the shared runtime before persistence', async () => {
    const history = [userMessage, assistantMessage];
    const findMany = vi.fn().mockResolvedValue(history);
    const agent = createAgentDouble();
    const transactionClient = {
      message: {
        create: vi.fn().mockResolvedValueOnce(userMessage).mockResolvedValueOnce(assistantMessage),
      },
      conversation: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = {
      conversation: { findFirst: vi.fn().mockResolvedValue(conversation) },
      message: { findMany },
      $transaction: vi.fn((operation: (client: typeof transactionClient) => Promise<unknown>) =>
        operation(transactionClient),
      ),
    } as unknown as PrismaService;
    const service = new ConversationsService(prisma, createIdentityProvider(), agent.service);

    await service.createMessage(conversationId, { content: 'next question' });

    expect(findMany).toHaveBeenCalledWith({
      where: { conversationId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    expect(agent.run).toHaveBeenCalledWith({
      history: [
        { role: 'user', content: 'hello' },
        { role: 'assistant', content: 'mock reply' },
      ],
      content: 'next question',
    });
  });
});
