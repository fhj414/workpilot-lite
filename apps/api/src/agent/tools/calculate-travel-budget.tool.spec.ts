import { describe, expect, it } from 'vitest';
import {
  calculateTravelBudgetSchema,
  executeCalculateTravelBudget,
} from './calculate-travel-budget.tool.js';

describe('calculate_travel_budget', () => {
  it('calculates every component and total deterministically', () => {
    expect(
      executeCalculateTravelBudget({
        days: 3,
        hotelDailyBudget: 600,
        transportBudget: 1_200,
        mealDailyBudget: 100,
      }),
    ).toEqual({
      hotelTotal: 1_800,
      mealTotal: 300,
      transportTotal: 1_200,
      totalBudget: 3_300,
    });
  });

  it.each([
    { days: 0, hotelDailyBudget: 600, transportBudget: 100, mealDailyBudget: 100 },
    { days: 366, hotelDailyBudget: 600, transportBudget: 100, mealDailyBudget: 100 },
    { days: 2, hotelDailyBudget: -1, transportBudget: 100, mealDailyBudget: 100 },
  ])('rejects unsafe budget input %#', (input) => {
    expect(() => calculateTravelBudgetSchema.parse(input)).toThrow();
  });
});
