import { Injectable, NotFoundException } from '@nestjs/common';
import { AgentRuntimeService } from '../agent/agent-runtime.service.js';
import type { AgentRuntimeEvent, AgentRuntimeResult } from '../agent/agent-runtime.types.js';
import { PrismaService } from '../database/prisma.service.js';
import { DemoIdentityProvider, type DemoIdentity } from '../identity/demo-identity.provider.js';
import type { CreateConversationInput, CreateMessageInput } from './conversation.schemas.js';

@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identityProvider: DemoIdentityProvider,
    private readonly agentRuntime: AgentRuntimeService,
  ) {}

  list() {
    const identity = this.identityProvider.getIdentity();
    return this.prisma.conversation.findMany({
      where: identity,
      orderBy: { updatedAt: 'desc' },
    });
  }

  create(input: CreateConversationInput) {
    const identity = this.identityProvider.getIdentity();
    return this.prisma.conversation.create({
      data: {
        ...identity,
        title: input.title ?? '新会话',
      },
    });
  }

  async listMessages(conversationId: string) {
    await this.assertOwned(conversationId);
    return this.prisma.message.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  async createMessage(conversationId: string, input: CreateMessageInput) {
    const result = await this.executeMessage(conversationId, input);
    return { userMessage: result.userMessage, assistantMessage: result.assistantMessage };
  }

  streamMessage(
    conversationId: string,
    input: CreateMessageInput,
    options: {
      signal?: AbortSignal;
      onEvent?: (event: AgentRuntimeEvent) => void | Promise<void>;
    },
  ) {
    return this.executeMessage(conversationId, input, options);
  }

  async assertOwnedConversation(conversationId: string) {
    return this.assertOwned(conversationId);
  }

  private async executeMessage(
    conversationId: string,
    input: CreateMessageInput,
    options: {
      signal?: AbortSignal;
      onEvent?: (event: AgentRuntimeEvent) => void | Promise<void>;
    } = {},
  ) {
    const identity = this.identityProvider.getIdentity();
    await this.assertOwned(conversationId, identity);
    const history = await this.prisma.message.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const runtime = await this.agentRuntime.run({
      history: history.map(({ role, content }) => ({ role, content })),
      content: input.content,
      ...(options.signal ? { signal: options.signal } : {}),
      ...(options.onEvent ? { onEvent: options.onEvent } : {}),
    });

    const messages = await this.prisma.$transaction(async (transaction) => {
      const userMessage = await transaction.message.create({
        data: {
          conversationId,
          role: 'user',
          content: input.content,
        },
      });
      const assistantMessage = await transaction.message.create({
        data: {
          conversationId,
          role: 'assistant',
          content: runtime.content,
        },
      });
      await transaction.conversation.updateMany({
        where: { id: conversationId, ...identity },
        data: { updatedAt: new Date() },
      });

      return { userMessage, assistantMessage };
    });

    return { ...messages, runtime } satisfies {
      userMessage: typeof messages.userMessage;
      assistantMessage: typeof messages.assistantMessage;
      runtime: AgentRuntimeResult;
    };
  }

  private async assertOwned(conversationId: string, identity?: DemoIdentity) {
    const currentIdentity = identity ?? this.identityProvider.getIdentity();
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, ...currentIdentity },
    });

    if (!conversation) {
      throw new NotFoundException('会话不存在');
    }

    return conversation;
  }
}
