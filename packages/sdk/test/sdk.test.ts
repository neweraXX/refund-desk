import assert from 'node:assert/strict';
import test from 'node:test';
import type { Program } from '@anchor-lang/core';
import { Keypair, PublicKey, TransactionInstruction } from '@solana/web3.js';
import {
  ata,
  buildRefund,
  buildSettle,
  buildCloseOrder,
  decodeProgramError,
  deriveAddresses,
  errorMessage,
  parseAmount,
  programErrorCode,
  PROGRAM_ID,
  u64le,
} from '../src/index.js';

type CapturedInstruction = {
  name: string;
  args: unknown[];
  accounts: Record<string, PublicKey>;
};

function stubProgram(calls: CapturedInstruction[]): Program {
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
                  programId: PublicKey.default,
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

test('amount parser uses integer micro-units and rejects excess precision', () => {
  assert.equal(parseAmount('100'), 100_000_000n);
  assert.equal(parseAmount('0.000001'), 1n);
  assert.throws(() => parseAmount('1.0000001'));
});

test('order seed encodes u64 little endian and derives stable PDAs', () => {
  assert.deepEqual([...u64le(258n)], [2, 1, 0, 0, 0, 0, 0, 0]);
  const key = new PublicKey('11111111111111111111111111111111');
  const first = deriveAddresses(key, key, key, 1n);
  const second = deriveAddresses(key, key, key, 1n);
  assert.equal(first.order.toBase58(), second.order.toBase58());
  assert.deepEqual(
    PublicKey.findProgramAddressSync(
      [Buffer.from('vault'), first.order.toBuffer()],
      PROGRAM_ID,
    )[0],
    first.vault,
  );
});

test('refund builder puts the explicit destination and vault PDA in IDL accounts', async () => {
  const calls: CapturedInstruction[] = [];
  const program = stubProgram(calls);
  const owner = Keypair.generate().publicKey;
  const support = Keypair.generate().publicKey;
  const payer = Keypair.generate().publicKey;
  const mint = Keypair.generate().publicKey;
  const destination = ata(support, mint);
  const expected = deriveAddresses(owner, mint, support, 7n);

  await buildRefund(
    program,
    support,
    owner,
    mint,
    payer,
    7n,
    parseAmount('20'),
    0n,
    1n,
    destination,
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0].accounts.payerToken.toBase58(), destination.toBase58());
  assert.equal(calls[0].accounts.vault.toBase58(), expected.vault.toBase58());
});

test('settlement builders derive the order and vault PDAs and pin the rent recipient', async () => {
  const calls: CapturedInstruction[] = [];
  const program = stubProgram(calls);
  const owner = Keypair.generate().publicKey;
  const payer = Keypair.generate().publicKey;
  const mint = Keypair.generate().publicKey;
  const merchantToken = Keypair.generate().publicKey;
  const expected = deriveAddresses(owner, mint, owner, 12n);

  await buildSettle(program, owner, mint, 12n, merchantToken);
  assert.equal(calls[0].name, 'settle');
  assert.equal(calls[0].accounts.order.toBase58(), expected.order.toBase58());
  assert.equal(calls[0].accounts.vault.toBase58(), expected.vault.toBase58());
  assert.equal(
    calls[0].accounts.merchantToken.toBase58(),
    merchantToken.toBase58(),
  );

  await buildCloseOrder(program, owner, mint, 12n, payer, merchantToken);
  assert.equal(calls[1].name, 'closeOrder');
  assert.equal(calls[1].accounts.order.toBase58(), expected.order.toBase58());
  assert.equal(calls[1].accounts.vault.toBase58(), expected.vault.toBase58());
  assert.equal(calls[1].accounts.rentRecipient.toBase58(), payer.toBase58());
  assert.equal(
    calls[1].accounts.merchantToken.toBase58(),
    merchantToken.toBase58(),
  );
});

test('program errors map to Vietnamese messages and expose their error code', () => {
  const error = new Error('Error Code: WrongRefundDestination');
  assert.equal(programErrorCode(error), 'WrongRefundDestination');
  assert.equal(
    errorMessage(error),
    'Chỉ được hoàn về đúng ví khách đã thanh toán.',
  );
  assert.match(errorMessage(new Error('Error Code: QuotaExceeded')), /hạn mức/);
});

test('decodes custom instruction errors through the IDL', () => {
  assert.deepEqual(
    decodeProgramError({ InstructionError: [1, { Custom: 6008 }] }),
    { name: 'WrongRefundDestination', code: 6008 },
  );
});

test('decodes Anchor error names from transaction logs', () => {
  assert.deepEqual(
    decodeProgramError(undefined, [
      'Program log: AnchorError thrown in programs/refund_desk/src/lib.rs:1. Error Code: QuotaExceeded. Error Number: 6018.',
    ]),
    { name: 'QuotaExceeded', code: 6018 },
  );
});
