import { z } from 'zod';

export const conversationIdSchema = z.uuid();

export const createConversationSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

export const createMessageSchema = z
  .object({
    content: z.string().trim().min(1).max(8_000),
  })
  .strict();

export type CreateConversationInput = z.infer<typeof createConversationSchema>;
export type CreateMessageInput = z.infer<typeof createMessageSchema>;
