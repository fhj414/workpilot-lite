import type { StructuredToolInterface } from '@langchain/core/tools';
import { Injectable } from '@nestjs/common';
import type { AgentIntent } from '../graph/agent.state.js';
import { calculateTravelBudgetTool } from './calculate-travel-budget.tool.js';
import { prepareTravelApplicationTool } from './prepare-travel-application.tool.js';
import { searchCompanyPolicyTool } from './search-company-policy.tool.js';

const toolsByIntent = {
  policy_question: [searchCompanyPolicyTool],
  travel_request: [calculateTravelBudgetTool, prepareTravelApplicationTool],
  general_chat: [],
} satisfies Record<AgentIntent, StructuredToolInterface[]>;

@Injectable()
export class ToolRegistry {
  getAllowedTools(intent: AgentIntent): StructuredToolInterface[] {
    return [...toolsByIntent[intent]];
  }

  isAllowed(intent: AgentIntent, toolName: string): boolean {
    return toolsByIntent[intent].some(({ name }) => name === toolName);
  }
}
