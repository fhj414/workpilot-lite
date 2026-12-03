import { describe, expect, it } from 'vitest';
import {
  conversationIdSchema,
  createConversationSchema,
  createMessageSchema,
} from './conversation.schemas.js';

describe('conversation schemas', () => {
  it('trims valid conversation titles and message content', () => {
    expect(createConversationSchema.parse({ title: '  季度规划  ' })).toEqual({
      title: '季度规划',
    });
    expect(createMessageSchema.parse({ content: '  hello  ' })).toEqual({ content: 'hello' });
  });

  it('accepts a conversation without a custom title', () => {
    expect(createConversationSchema.parse({})).toEqual({});
  });

  it('rejects empty and oversized text', () => {
    expect(() => createConversationSchema.parse({ title: '   ' })).toThrow();
    expect(() => createConversationSchema.parse({ title: 'a'.repeat(121) })).toThrow();
    expect(() => createMessageSchema.parse({ content: '   ' })).toThrow();
    expect(() => createMessageSchema.parse({ content: 'a'.repeat(8_001) })).toThrow();
  });

  it('rejects ownership fields from request bodies', () => {
    expect(() => createConversationSchema.parse({ tenantId: 'attacker' })).toThrow();
    expect(() => createMessageSchema.parse({ content: 'hello', userId: 'attacker' })).toThrow();
  });

  it('accepts only UUID conversation ids', () => {
    expect(conversationIdSchema.parse('7dfc58f1-ea6b-490f-9cb4-d029de4a996a')).toBe(
      '7dfc58f1-ea6b-490f-9cb4-d029de4a996a',
    );
    expect(() => conversationIdSchema.parse('not-a-uuid')).toThrow();
  });
});
