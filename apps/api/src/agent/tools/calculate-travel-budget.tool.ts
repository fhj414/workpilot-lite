import { tool } from '@langchain/core/tools';
import { z } from 'zod';

const budgetAmount = z.number().finite().nonnegative().max(10_000_000);

export const calculateTravelBudgetSchema = z.object({
  days: z.number().int().min(1).max(365).describe('出差自然日天数，范围 1 到 365'),
  hotelDailyBudget: budgetAmount.describe('每日住宿预算'),
  transportBudget: budgetAmount.describe('本次差旅交通预算总额'),
  mealDailyBudget: budgetAmount.describe('每日餐饮预算'),
});

export type CalculateTravelBudgetInput = z.infer<typeof calculateTravelBudgetSchema>;

export interface TravelBudgetResult {
  hotelTotal: number;
  mealTotal: number;
  transportTotal: number;
  totalBudget: number;
}

export function executeCalculateTravelBudget(
  input: CalculateTravelBudgetInput,
): TravelBudgetResult {
  const hotelTotal = input.days * input.hotelDailyBudget;
  const mealTotal = input.days * input.mealDailyBudget;
  const transportTotal = input.transportBudget;

  return {
    hotelTotal,
    mealTotal,
    transportTotal,
    totalBudget: hotelTotal + mealTotal + transportTotal,
  };
}

export const calculateTravelBudgetTool = tool(
  (input) => JSON.stringify(executeCalculateTravelBudget(input)),
  {
    name: 'calculate_travel_budget',
    description: '使用确定性公式计算住宿、餐饮、交通和差旅总预算，不得由模型自行估算。',
    schema: calculateTravelBudgetSchema,
  },
);
