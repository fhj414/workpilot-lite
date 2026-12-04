import { describe, expect, it } from 'vitest';
import {
  executeSearchCompanyPolicy,
  searchCompanyPolicySchema,
} from './search-company-policy.tool.js';

describe('search_company_policy', () => {
  it('returns matching policy content with an explicit simulated-data marker', () => {
    expect(executeSearchCompanyPolicy({ query: '北京出差住宿标准是多少' })).toEqual({
      category: '住宿标准',
      content: '一线城市住宿预算上限为每人每天 800 元，其他城市为每人每天 600 元。',
      source: 'WorkPilot Lite 模拟差旅制度（Day 2）',
      simulated: true,
    });
  });

  it('rejects an empty policy query', () => {
    expect(() => searchCompanyPolicySchema.parse({ query: '   ' })).toThrow();
  });
});
