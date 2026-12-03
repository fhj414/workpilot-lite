import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  conversationIdSchema,
  createConversationSchema,
  createMessageSchema,
  type CreateConversationInput,
  type CreateMessageInput,
} from './conversation.schemas.js';
import { ConversationsService } from './conversations.service.js';

@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Get()
  list() {
    return this.conversationsService.list();
  }

  @Post()
  create(@Body({ schema: createConversationSchema }) input: CreateConversationInput) {
    return this.conversationsService.create(input);
  }

  @Get(':id/messages')
  listMessages(@Param('id', { schema: conversationIdSchema }) id: string) {
    return this.conversationsService.listMessages(id);
  }

  @Post(':id/messages')
  createMessage(
    @Param('id', { schema: conversationIdSchema }) id: string,
    @Body({ schema: createMessageSchema }) input: CreateMessageInput,
  ) {
    return this.conversationsService.createMessage(id, input);
  }
}
