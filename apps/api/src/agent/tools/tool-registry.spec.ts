import { describe, expect, it } from 'vitest';
import { ToolRegistry } from './tool-registry.js';

describe('ToolRegistry', () => {
  const registry = new ToolRegistry();

  it('exposes only the policy search tool for policy questions', () => {
    expect(registry.getAllowedTools('policy_question').map(({ name }) => name)).toEqual([
      'search_company_policy',
    ]);
  });

  it('exposes only deterministic travel tools for travel requests', () => {
    expect(registry.getAllowedTools('travel_request').map(({ name }) => name)).toEqual([
      'calculate_travel_budget',
      'prepare_travel_application',
    ]);
  });

  it('does not expose business tools for general chat', () => {
    expect(registry.getAllowedTools('general_chat')).toEqual([]);
    expect(registry.isAllowed('general_chat', 'search_company_policy')).toBe(false);
  });
});
