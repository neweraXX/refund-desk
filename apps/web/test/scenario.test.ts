import assert from 'node:assert/strict';
import test from 'node:test';
import type { Program } from '@anchor-lang/core';
import { Keypair, PublicKey, TransactionInstruction } from '@solana/web3.js';
import { ata, deriveAddresses, PROGRAM_ID } from '@refund-desk/sdk';
import { createScenario, type DemoContext } from '../src/scenario.js';
import { createDemoSession } from '../src/session.js';

type CapturedInstruction = {
  name: string;
  args: unknown[];
  accounts: Record<string, PublicKey>;
};

function programStub(calls: CapturedInstruction[]): Program {
  const methods = new Proxy(
    {},
    {
      get(_target, name: string) {
        return (...args: unknown[]) => ({
          accounts(accounts: Record<string, PublicKey>) {
            calls.push({ name, args, accounts });
            return {
              async instruction() {
                return new TransactionInstruction({
                  programId: PROGRAM_ID,
                  keys: [],
                  data: Buffer.alloc(0),
                });
              },
            };
          },
        });
      },
    },
  );
  return { methods } as unknown as Program;
}

function testContext(calls: CapturedInstruction[]): DemoContext {
  const wallets = {
    owner: Keypair.generate().publicKey,
    support: Keypair.generate().publicKey,
    payer: Keypair.generate().publicKey,
    sharedWallet: Keypair.generate().publicKey,
  };
  return {
    program: programStub(calls),
    mint: Keypair.generate().publicKey,
    wallets,
    orderId: 3n,
    permissionRevision: 1n,
  };
}

test('wrong-wallet step tries 100 to Tuấn ATA and expects WrongRefundDestination before quota check', async () => {
  const calls: CapturedInstruction[] = [];
  const context = testContext(calls);
  const step = createScenario().find(({ id }) => id === 'wrong-destination');
  assert.ok(step);

  await step.build(context);

  const refundCall = calls.find(({ name }) => name === 'refund');
  assert.ok(refundCall);
  assert.equal(
    refundCall.accounts.payerToken.toBase58(),
    ata(context.wallets.support, context.mint).toBase58(),
  );
  assert.equal(refundCall.args[0]?.toString(), '100000000');
  assert.equal(refundCall.args[1]?.toString(), '0');
  assert.deepEqual(step.expected, {
    kind: 'failure',
    programError: 'WrongRefundDestination',
  });
  assert.equal(step.skipPreflight, true);
});

test('valid refund targets the payer ATA and vault PDA', async () => {
  const calls: CapturedInstruction[] = [];
  const context = testContext(calls);
  const step = createScenario().find(({ id }) => id === 'refund-20');
  assert.ok(step);

  await step.build(context);

  const refundCall = calls.find(({ name }) => name === 'refund');
  assert.ok(refundCall);
  const addresses = deriveAddresses(
    context.wallets.owner,
    context.mint,
    context.wallets.support,
    context.orderId,
  );
  assert.equal(
    refundCall.accounts.payerToken.toBase58(),
    ata(context.wallets.payer, context.mint).toBase58(),
  );
  assert.equal(
    refundCall.accounts.vault.toBase58(),
    addresses.vault.toBase58(),
  );
  assert.deepEqual(step.expected, { kind: 'success' });
  assert.equal(step.skipPreflight, false);
});

test('quota step expects QuotaExceeded and sends amount 15 after 20 refunded', async () => {
  const calls: CapturedInstruction[] = [];
  const context = testContext(calls);
  const step = createScenario().find(({ id }) => id === 'quota-exceeded');
  assert.ok(step);

  await step.build(context);

  const refundCall = calls.find(({ name }) => name === 'refund');
  assert.ok(refundCall);
  assert.equal(refundCall.args[0]?.toString(), '15000000');
  assert.equal(refundCall.args[1]?.toString(), '20000000');
  assert.deepEqual(step.expected, {
    kind: 'failure',
    programError: 'QuotaExceeded',
  });
  assert.equal(step.skipPreflight, true);
});

test('old way transfers only from shared wallet to Tuấn and never spends customer tokens', async () => {
  const calls: CapturedInstruction[] = [];
  const context = testContext(calls);
  const step = createScenario().find(({ id }) => id === 'old-way-transfer');
  assert.ok(step);

  const instructions = await step.build(context);
  const transfer = instructions.at(-1);
  assert.ok(transfer);
  assert.equal(
    transfer.keys[0]?.pubkey.toBase58(),
    ata(context.wallets.sharedWallet, context.mint).toBase58(),
  );
  assert.equal(
    transfer.keys[1]?.pubkey.toBase58(),
    ata(context.wallets.support, context.mint).toBase58(),
  );
  assert.notEqual(
    transfer.keys[0]?.pubkey.toBase58(),
    ata(context.wallets.payer, context.mint).toBase58(),
  );
  assert.equal(step.actor, 'support');
  assert.deepEqual(step.additionalSigners, ['sharedWallet']);
  assert.equal(
    instructions[0]?.keys[0]?.pubkey.toBase58(),
    context.wallets.support.toBase58(),
    'Tuấn pays to create his session ATA',
  );
});

test('starting sessions creates fresh owner/support keys and funds only from funder', () => {
  const funder = Keypair.generate().publicKey;
  const first = createDemoSession(funder);
  const second = createDemoSession(funder);

  assert.notEqual(
    first.owner.publicKey.toBase58(),
    second.owner.publicKey.toBase58(),
  );
  assert.notEqual(
    first.support.publicKey.toBase58(),
    second.support.publicKey.toBase58(),
  );
  for (const session of [first, second]) {
    assert.equal(session.fundingInstructions.length, 2);
    assert.deepEqual(
      session.fundingInstructions.map((instruction) =>
        instruction.keys[0]?.pubkey.toBase58(),
      ),
      [funder.toBase58(), funder.toBase58()],
    );
    assert.deepEqual(
      session.fundingInstructions.map((instruction) =>
        instruction.keys[1]?.pubkey.toBase58(),
      ),
      [
        session.owner.publicKey.toBase58(),
        session.support.publicKey.toBase58(),
      ],
    );
  }
});
