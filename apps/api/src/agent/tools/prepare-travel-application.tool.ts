import { tool } from '@langchain/core/tools';
import { z } from 'zod';

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

const isoDate = z.string().refine(isIsoDate, '日期必须是有效的 YYYY-MM-DD');

export const prepareTravelApplicationSchema = z
  .object({
    destination: z.string().trim().min(1).max(100),
    startDate: isoDate,
    endDate: isoDate,
    reason: z.string().trim().min(2).max(1_000),
    estimatedBudget: z.number().finite().nonnegative().max(10_000_000),
  })
  .superRefine((input, context) => {
    if (input.startDate > input.endDate) {
      context.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: '结束日期不得早于开始日期',
      });
    }
  });

export type PrepareTravelApplicationInput = z.infer<typeof prepareTravelApplicationSchema>;

export interface TravelApplicationDraft extends PrepareTravelApplicationInput {
  status: 'draft';
  notice: string;
}

export function executePrepareTravelApplication(
  input: PrepareTravelApplicationInput,
): TravelApplicationDraft {
  return {
    status: 'draft',
    destination: input.destination,
    startDate: input.startDate,
    endDate: input.endDate,
    reason: input.reason,
    estimatedBudget: input.estimatedBudget,
    notice: '仅为模拟差旅申请草稿，尚未提交审批，也未写入正式业务系统。',
  };
}

export const prepareTravelApplicationTool = tool(
  (input) => JSON.stringify(executePrepareTravelApplication(input)),
  {
    name: 'prepare_travel_application',
    description:
      '生成结构化差旅申请草稿。只生成草稿，不提交审批、不写入数据库，也不触发任何外部操作。',
    schema: prepareTravelApplicationSchema,
  },
);
