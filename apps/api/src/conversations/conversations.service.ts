import { Injectable, NotFoundException } from '@nestjs/common';
import { MockAgentService } from '../agent/mock-agent.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { DemoIdentityProvider, type DemoIdentity } from '../identity/demo-identity.provider.js';
import type { CreateConversationInput, CreateMessageInput } from './conversation.schemas.js';

@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identityProvider: DemoIdentityProvider,
    private readonly mockAgent: MockAgentService,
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
    const identity = this.identityProvider.getIdentity();
    await this.assertOwned(conversationId, identity);
    const reply = await this.mockAgent.generateReply(input.content);

    return this.prisma.$transaction(async (transaction) => {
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
          content: reply,
        },
      });
      await transaction.conversation.updateMany({
        where: { id: conversationId, ...identity },
        data: { updatedAt: new Date() },
      });

      return { userMessage, assistantMessage };
    });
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
