import { tool } from '@langchain/core/tools';
import { z } from 'zod';

export const searchCompanyPolicySchema = z.object({
  query: z.string().trim().min(1).max(500).describe('需要查询的企业差旅制度问题'),
});

export type SearchCompanyPolicyInput = z.infer<typeof searchCompanyPolicySchema>;

interface SimulatedPolicy {
  category: string;
  content: string;
  keywords: string[];
}

const source = 'WorkPilot Lite 模拟差旅制度（Day 2）';
const policies: SimulatedPolicy[] = [
  {
    category: '住宿标准',
    content: '一线城市住宿预算上限为每人每天 800 元，其他城市为每人每天 600 元。',
    keywords: ['住宿', '酒店', '宾馆', '北京', '上海', '广州', '深圳'],
  },
  {
    category: '交通标准',
    content: '员工应优先选择经济舱或二等座；超出标准的交通安排需要额外审批。',
    keywords: ['交通', '机票', '飞机', '火车', '高铁', '经济舱', '二等座'],
  },
  {
    category: '餐饮补贴',
    content: '差旅餐饮补贴模拟标准为每人每天 100 元，已统一安排餐食的时段不重复报销。',
    keywords: ['餐饮', '餐费', '吃饭', '补贴'],
  },
];

export interface SearchCompanyPolicyResult {
  category: string;
  content: string;
  source: string;
  simulated: true;
}

export function executeSearchCompanyPolicy(
  input: SearchCompanyPolicyInput,
): SearchCompanyPolicyResult {
  const normalized = input.query.toLowerCase();
  const match = policies.find(({ keywords }) =>
    keywords.some((keyword) => normalized.includes(keyword.toLowerCase())),
  );

  if (!match) {
    return {
      category: '未匹配',
      content: '模拟制度库中未找到直接匹配的条目，请说明需要查询的差旅制度类别。',
      source,
      simulated: true,
    };
  }

  return {
    category: match.category,
    content: match.content,
    source,
    simulated: true,
  };
}

export const searchCompanyPolicyTool = tool(
  (input) => JSON.stringify(executeSearchCompanyPolicy(input)),
  {
    name: 'search_company_policy',
    description:
      '查询 WorkPilot Lite 的本地模拟企业差旅制度。结果不是用户所在企业的真实制度，回答时必须明确标记为模拟数据。',
    schema: searchCompanyPolicySchema,
  },
);
