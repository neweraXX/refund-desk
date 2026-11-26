import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
} from '@solana/spl-token';
import type { Program } from '@anchor-lang/core';
import { PublicKey, TransactionInstruction } from '@solana/web3.js';
import {
  buildAddSupport,
  buildCreateShop,
  buildPayOrder,
  buildRefund,
  buildSetSupport,
  parseAmount,
} from '@refund-desk/sdk';

export type Actor = 'owner' | 'support' | 'payer' | 'sharedWallet';
export type ExpectedResult =
  { kind: 'success' } | { kind: 'failure'; programError: string };

export type DemoContext = {
  program: Program;
  mint: PublicKey;
  wallets: Record<Actor, PublicKey>;
  orderId: bigint;
  permissionRevision: bigint;
};

export type ScenarioStep = {
  id: string;
  label: string;
  actor: Actor;
  expected: ExpectedResult;
  skipPreflight: boolean;
  additionalSigners: Actor[];
  build(context: DemoContext): Promise<TransactionInstruction[]>;
};

export function createScenario(): ScenarioStep[] {
  return [
    {
      id: 'create-shop',
      label: 'Mai tạo shop 300 giây và cấp hạn mức 30',
      actor: 'owner',
      expected: { kind: 'success' },
      skipPreflight: false,
      additionalSigners: [],
      async build(context) {
        const shop = await buildCreateShop(
          context.program,
          context.wallets.owner,
          context.mint,
          300,
        );
        const permission = await buildAddSupport(
          context.program,
          context.wallets.owner,
          context.mint,
          context.wallets.support,
          parseAmount('30'),
        );
        return [shop, permission];
      },
    },
    {
      id: 'pay-order',
      label: 'Khách trả 100 DemoUSD',
      actor: 'payer',
      expected: { kind: 'success' },
      skipPreflight: false,
      additionalSigners: [],
      async build(context) {
        return [
          await buildPayOrder(
            context.program,
            context.wallets.payer,
            context.wallets.owner,
            context.mint,
            context.orderId,
            parseAmount('100'),
          ),
        ];
      },
    },
    {
      id: 'wrong-destination',
      label: 'Tuấn thử hoàn 20 về ví mình',
      actor: 'support',
      expected: {
        kind: 'failure',
        programError: 'WrongRefundDestination',
      },
      skipPreflight: true,
      additionalSigners: [],
      async build(context) {
        const supportAta = getAssociatedTokenAddressSync(
          context.mint,
          context.wallets.support,
          false,
          TOKEN_PROGRAM_ID,
          ASSOCIATED_TOKEN_PROGRAM_ID,
        );
        return [
          createAssociatedTokenAccountIdempotentInstruction(
            context.wallets.support,
            supportAta,
            context.wallets.support,
            context.mint,
          ),
          await buildRefund(
            context.program,
            context.wallets.support,
            context.wallets.owner,
            context.mint,
            context.wallets.payer,
            context.orderId,
            parseAmount('20'),
            0n,
            context.permissionRevision,
            supportAta,
          ),
        ];
      },
    },
    {
      id: 'refund-20',
      label: 'Hoàn 20 đúng khách',
      actor: 'support',
      expected: { kind: 'success' },
      skipPreflight: false,
      additionalSigners: [],
      async build(context) {
        const payerAta = getAssociatedTokenAddressSync(
          context.mint,
          context.wallets.payer,
          false,
          TOKEN_PROGRAM_ID,
          ASSOCIATED_TOKEN_PROGRAM_ID,
        );
        return [
          createAssociatedTokenAccountIdempotentInstruction(
            context.wallets.support,
            payerAta,
            context.wallets.payer,
            context.mint,
          ),
          await buildRefund(
            context.program,
            context.wallets.support,
            context.wallets.owner,
            context.mint,
            context.wallets.payer,
            context.orderId,
            parseAmount('20'),
            0n,
            context.permissionRevision,
            payerAta,
          ),
        ];
      },
    },
    {
      id: 'quota-exceeded',
      label: 'Tuấn thử hoàn thêm 15, vượt hạn mức',
      actor: 'support',
      expected: { kind: 'failure', programError: 'QuotaExceeded' },
      skipPreflight: true,
      additionalSigners: [],
      async build(context) {
        const payerAta = getAssociatedTokenAddressSync(
          context.mint,
          context.wallets.payer,
          false,
          TOKEN_PROGRAM_ID,
          ASSOCIATED_TOKEN_PROGRAM_ID,
        );
        return [
          await buildRefund(
            context.program,
            context.wallets.support,
            context.wallets.owner,
            context.mint,
            context.wallets.payer,
            context.orderId,
            parseAmount('15'),
            parseAmount('20'),
            context.permissionRevision,
            payerAta,
          ),
        ];
      },
    },
    {
      id: 'revoke-support',
      label: 'Mai thu hồi quyền của Tuấn',
      actor: 'owner',
      expected: { kind: 'success' },
      skipPreflight: false,
      additionalSigners: [],
      async build(context) {
        return [
          await buildSetSupport(
            context.program,
            context.wallets.owner,
            context.mint,
            context.wallets.support,
            false,
            parseAmount('30'),
            context.permissionRevision,
          ),
        ];
      },
    },
    {
      id: 'revoked-refund',
      label: 'Tuấn thử lại sau khi bị thu hồi',
      actor: 'support',
      expected: { kind: 'failure', programError: 'PermissionRevoked' },
      skipPreflight: true,
      additionalSigners: [],
      async build(context) {
        const payerAta = getAssociatedTokenAddressSync(
          context.mint,
          context.wallets.payer,
          false,
          TOKEN_PROGRAM_ID,
          ASSOCIATED_TOKEN_PROGRAM_ID,
        );
        return [
          await buildRefund(
            context.program,
            context.wallets.support,
            context.wallets.owner,
            context.mint,
            context.wallets.payer,
            context.orderId,
            parseAmount('1'),
            parseAmount('20'),
            context.permissionRevision + 1n,
            payerAta,
          ),
        ];
      },
    },
    {
      id: 'old-way-transfer',
      label: 'Tuấn gửi 100 về ví mình (cách cũ)',
      actor: 'sharedWallet',
      expected: { kind: 'success' },
      skipPreflight: false,
      additionalSigners: ['payer', 'support'],
      async build(context) {
        const sharedAta = getAssociatedTokenAddressSync(
          context.mint,
          context.wallets.sharedWallet,
          false,
          TOKEN_PROGRAM_ID,
          ASSOCIATED_TOKEN_PROGRAM_ID,
        );
        const supportAta = getAssociatedTokenAddressSync(
          context.mint,
          context.wallets.support,
          false,
          TOKEN_PROGRAM_ID,
          ASSOCIATED_TOKEN_PROGRAM_ID,
        );
        const payerAta = getAssociatedTokenAddressSync(
          context.mint,
          context.wallets.payer,
          false,
          TOKEN_PROGRAM_ID,
          ASSOCIATED_TOKEN_PROGRAM_ID,
        );
        return [
          createAssociatedTokenAccountIdempotentInstruction(
            context.wallets.support,
            supportAta,
            context.wallets.support,
            context.mint,
          ),
          createTransferInstruction(
            payerAta,
            sharedAta,
            context.wallets.payer,
            parseAmount('100'),
          ),
          createTransferInstruction(
            sharedAta,
            supportAta,
            context.wallets.sharedWallet,
            parseAmount('100'),
          ),
        ];
      },
    },
  ];
}
