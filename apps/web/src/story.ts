import {
  moneyFlowDemoStory,
  type MoneyFlowSceneData,
  type MoneyFlowStoryData,
} from './components/story/money-flow-data';
import type { DemoManifest, StepResult } from './useDemo';

export type StoryBalanceSnapshot = {
  customer: number;
  vault: number;
  support: number;
  sharedWallet: number;
};

export type StoryBalanceSnapshots = Partial<
  Record<string, StoryBalanceSnapshot>
>;

const REQUIRED_STEPS = [
  'old-way-transfer',
  'wrong-destination',
  'refund-20',
  'quota-exceeded',
  'revoke-support',
  'revoked-refund',
] as const;

const TX_LABELS: Record<string, string> = {
  'old-way-transfer': 'Cách cũ · Explorer',
  'wrong-destination': 'Giao dịch bị chặn · Explorer',
  'refund-20': 'Hoàn 20 · Explorer',
  'quota-exceeded': 'Vượt hạn mức · Explorer',
  'revoke-support': 'Thu hồi quyền · Explorer',
  'revoked-refund': 'Thử lại sau khi thu hồi · Explorer',
};

function asAmount(value: string | undefined, fallback: number): number {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : fallback;
}

function txLink(
  result: StepResult,
): { label: string; url: string } | undefined {
  return result.signature
    ? {
        label: TX_LABELS[result.id] ?? 'Mở giao dịch · Explorer',
        url: `https://explorer.solana.com/tx/${encodeURIComponent(result.signature)}?cluster=devnet`,
      }
    : undefined;
}

function resultFor(results: StepResult[], id: string): StepResult | undefined {
  return results.find(
    (result) => result.id === id && result.matchesExpectation,
  );
}

function balanceScene(
  snapshot: StoryBalanceSnapshot | undefined,
  demo: MoneyFlowSceneData,
  useSharedWallet = false,
): MoneyFlowSceneData {
  if (!snapshot) return demo;
  return {
    ...demo,
    balances: {
      customer: snapshot.customer,
      vault: useSharedWallet ? snapshot.sharedWallet : snapshot.vault,
      support: snapshot.support,
    },
  };
}

export function buildStoryData(
  results: StepResult[],
  balanceSnapshots: StoryBalanceSnapshots,
  manifest: DemoManifest | undefined,
): MoneyFlowStoryData {
  const oldWay = resultFor(results, 'old-way-transfer');
  const wrongDestination = resultFor(results, 'wrong-destination');
  const refund = resultFor(results, 'refund-20');
  const quota = resultFor(results, 'quota-exceeded');
  const revoke = resultFor(results, 'revoke-support');
  const revoked = resultFor(results, 'revoked-refund');
  const allStepsPresent = REQUIRED_STEPS.every(
    (id) => resultFor(results, id)?.signature,
  );
  const complete = Boolean(manifest?.programId && allStepsPresent);

  const oldLinks = oldWay
    ? [txLink(oldWay)].filter((link): link is NonNullable<typeof link> =>
        Boolean(link),
      )
    : [];
  const wrongLink = wrongDestination ? txLink(wrongDestination) : undefined;
  const rulesLinks = [refund, quota, revoke, revoked]
    .map((result) => result && txLink(result))
    .filter((link): link is NonNullable<typeof link> => Boolean(link));
  const proofLinks = REQUIRED_STEPS.map((id) => {
    const result = resultFor(results, id);
    return result && txLink(result);
  }).filter((link): link is NonNullable<typeof link> => Boolean(link));

  const rulesDemo = moneyFlowDemoStory.rules;
  const scenes: Omit<MoneyFlowStoryData, 'source'> = {
    problem: moneyFlowDemoStory.problem,
    oldWay:
      oldWay?.signature && balanceSnapshots[oldWay.id]
        ? {
            ...balanceScene(
              balanceSnapshots[oldWay.id],
              moneyFlowDemoStory.oldWay,
              true,
            ),
            txLinks: oldLinks,
          }
        : moneyFlowDemoStory.oldWay,
    refundDesk:
      wrongDestination?.signature && balanceSnapshots[wrongDestination.id]
        ? {
            ...balanceScene(
              balanceSnapshots[wrongDestination.id],
              moneyFlowDemoStory.refundDesk,
            ),
            reason: wrongDestination.message,
            txLinks: wrongLink ? [wrongLink] : [],
          }
        : moneyFlowDemoStory.refundDesk,
    rules:
      refund?.signature &&
      quota?.signature &&
      revoke?.signature &&
      revoked?.signature &&
      balanceSnapshots[revoked.id]
        ? {
            ...balanceScene(balanceSnapshots[revoked.id], rulesDemo),
            quota: { used: 20, limit: 30 },
            reason: {
              quota: quota.message,
              revoked: revoked.message,
            },
            txLinks: rulesLinks,
          }
        : rulesDemo,
    proof:
      complete && manifest
        ? {
            ...moneyFlowDemoStory.proof,
            txLinks: [
              {
                label: 'Mở chương trình trên Explorer · devnet',
                url: `https://explorer.solana.com/address/${encodeURIComponent(manifest.programId)}?cluster=devnet`,
              },
              ...proofLinks,
            ],
          }
        : moneyFlowDemoStory.proof,
  };

  return { ...scenes, source: complete ? 'devnet' : 'demo' };
}
