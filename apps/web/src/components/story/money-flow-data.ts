export type MoneyFlowBalances = {
  customer: number;
  vault: number;
  support: number;
};

export type MoneyFlowQuota = {
  used: number;
  limit: number;
};

export type MoneyFlowTxLink = {
  label: string;
  url: string;
};

export type MoneyFlowReason =
  | string
  | {
      wallet?: string;
      quota?: string;
      revoked?: string;
    };

export type MoneyFlowSceneData = {
  /** End-state balance snapshot for the scene. */
  balances: MoneyFlowBalances;
  quota: MoneyFlowQuota;
  reason?: MoneyFlowReason;
  txLinks?: MoneyFlowTxLink[];
};

export type MoneyFlowStoryData = {
  source: 'demo' | 'devnet';
  problem: MoneyFlowSceneData;
  oldWay: MoneyFlowSceneData;
  refundDesk: MoneyFlowSceneData;
  rules: MoneyFlowSceneData;
  proof: MoneyFlowSceneData;
};

export const moneyFlowDemoStory: MoneyFlowStoryData = {
  source: 'demo',
  problem: {
    balances: { customer: 1000, vault: 0, support: 0 },
    quota: { used: 0, limit: 30 },
  },
  oldWay: {
    balances: { customer: 900, vault: 0, support: 100 },
    quota: { used: 0, limit: 30 },
  },
  refundDesk: {
    balances: { customer: 900, vault: 100, support: 0 },
    quota: { used: 0, limit: 30 },
    reason: 'Chỉ được hoàn về ví đã thanh toán',
  },
  rules: {
    balances: { customer: 920, vault: 80, support: 0 },
    quota: { used: 20, limit: 30 },
    reason: {
      quota: 'Vượt hạn mức hôm nay',
      revoked: 'Quyền đã bị thu hồi',
    },
  },
  proof: {
    balances: { customer: 920, vault: 80, support: 0 },
    quota: { used: 20, limit: 30 },
  },
};
