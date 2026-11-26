import assert from 'node:assert/strict';
import test from 'node:test';
import type { StepResult } from '../src/useDemo.js';
import { buildStoryData, type StoryBalanceSnapshot } from '../src/story.js';

const ids = [
  'old-way-transfer',
  'wrong-destination',
  'refund-20',
  'quota-exceeded',
  'revoke-support',
  'revoked-refund',
];

function resultsFor(idsToInclude = ids): StepResult[] {
  return idsToInclude.map((id) => ({
    id,
    label: id,
    expected: { kind: 'success' },
    succeeded:
      id !== 'wrong-destination' &&
      id !== 'quota-exceeded' &&
      id !== 'revoked-refund',
    errorCode:
      id === 'wrong-destination'
        ? 'WrongRefundDestination'
        : id === 'quota-exceeded'
          ? 'QuotaExceeded'
          : id === 'revoked-refund'
            ? 'PermissionRevoked'
            : undefined,
    message:
      id === 'wrong-destination'
        ? 'Chỉ được hoàn về đúng ví khách đã thanh toán.'
        : id === 'quota-exceeded'
          ? 'Số hoàn vượt hạn mức còn lại trong ngày UTC.'
          : id === 'revoked-refund'
            ? 'Chủ shop đã thu hồi quyền này.'
            : `Đã ghi nhận ${id}.`,
    signature: `signature-${id}`,
    matchesExpectation: true,
  }));
}

const snapshot: StoryBalanceSnapshot = {
  customer: 920,
  vault: 80,
  support: 100,
  sharedWallet: 900,
};
const snapshots = {
  ...Object.fromEntries(ids.map((id) => [id, snapshot])),
  'wrong-destination': { ...snapshot, support: 0 },
};
const manifest = {
  cluster: 'devnet',
  programId: 'Program123',
  mint: 'Mint123',
  wallets: {},
};

test('builds devnet scenes with transaction links, decoded reasons and program link', () => {
  const data = buildStoryData(resultsFor(), snapshots, manifest);

  assert.equal(data.source, 'devnet');
  assert.equal(data.oldWay.balances.vault, 900);
  assert.match(
    data.oldWay.txLinks?.[0]?.url ?? '',
    /tx\/signature-old-way-transfer/,
  );
  assert.equal(
    data.refundDesk.reason,
    'Chỉ được hoàn về đúng ví khách đã thanh toán.',
  );
  assert.equal(data.refundDesk.balances.support, 0);
  assert.equal(
    data.refundDesk.txLinks?.[0]?.label,
    'Giao dịch bị chặn · Explorer',
  );
  assert.equal(
    data.rules.reason && typeof data.rules.reason === 'object'
      ? data.rules.reason.quota
      : undefined,
    'Số hoàn vượt hạn mức còn lại trong ngày UTC.',
  );
  assert.deepEqual(data.rules.quota, { used: 20, limit: 30 });
  assert.match(
    data.proof.txLinks?.[0]?.url ?? '',
    /address\/Program123\?cluster=devnet/,
  );
  assert.equal(data.proof.txLinks?.length, ids.length + 1);
});

test('keeps demo scenes and source when a required step is missing', () => {
  const data = buildStoryData(resultsFor(ids.slice(1)), snapshots, manifest);

  assert.equal(data.source, 'demo');
  assert.equal(data.oldWay.balances.vault, 0);
  assert.equal(data.proof.txLinks, undefined);
});
