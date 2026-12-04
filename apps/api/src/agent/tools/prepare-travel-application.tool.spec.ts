import { describe, expect, it } from 'vitest';
import {
  executePrepareTravelApplication,
  prepareTravelApplicationSchema,
} from './prepare-travel-application.tool.js';

describe('prepare_travel_application', () => {
  it('returns a structured draft without claiming submission or approval', () => {
    expect(
      executePrepareTravelApplication({
        destination: '上海',
        startDate: '2027-01-10',
        endDate: '2027-01-12',
        reason: '客户方案评审',
        estimatedBudget: 3_300,
      }),
    ).toEqual({
      status: 'draft',
      destination: '上海',
      startDate: '2027-01-10',
      endDate: '2027-01-12',
      reason: '客户方案评审',
      estimatedBudget: 3_300,
      notice: '仅为模拟差旅申请草稿，尚未提交审批，也未写入正式业务系统。',
    });
  });

  it.each([
    {
      destination: '上海',
      startDate: '2027-01-12',
      endDate: '2027-01-10',
      reason: '客户方案评审',
      estimatedBudget: 3_300,
    },
    {
      destination: '',
      startDate: '2027-01-10',
      endDate: '2027-01-12',
      reason: '客户方案评审',
      estimatedBudget: 3_300,
    },
    {
      destination: '上海',
      startDate: 'not-a-date',
      endDate: '2027-01-12',
      reason: '客户方案评审',
      estimatedBudget: -1,
    },
  ])('rejects invalid draft input %#', (input) => {
    expect(() => prepareTravelApplicationSchema.parse(input)).toThrow();
  });
});
