import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnchorProvider, type Wallet as AnchorWallet } from '@anchor-lang/core';
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
  type TransactionSignature,
} from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import {
  client,
  deriveAddresses,
  errorMessage,
  parseAmount,
  programErrorCode,
  PROGRAM_ID,
  buildSetSupport,
} from '@refund-desk/sdk';
import {
  createScenario,
  type Actor,
  type ExpectedResult,
  type ScenarioStep,
} from './scenario';

export type DemoManifest = {
  cluster: string;
  programId: string;
  mint: string;
  wallets: Record<string, string>;
};

export type StepResult = {
  id: string;
  label: string;
  expected: ExpectedResult;
  succeeded: boolean;
  errorCode?: string;
  message: string;
  signature?: string;
  matchesExpectation: boolean;
};

const connection = new Connection('https://api.devnet.solana.com', 'confirmed');
const actors: Actor[] = ['owner', 'support', 'payer', 'sharedWallet'];

function walletFor(keypair: Keypair): AnchorWallet {
  return {
    publicKey: keypair.publicKey,
    payer: keypair,
    async signTransaction<T extends Transaction | VersionedTransaction>(
      transaction: T,
    ): Promise<T> {
      if (transaction instanceof Transaction) {
        transaction.partialSign(keypair);
      } else {
        transaction.sign([keypair]);
      }
      return transaction;
    },
    async signAllTransactions<T extends Transaction | VersionedTransaction>(
      transactions: T[],
    ): Promise<T[]> {
      return transactions.map((transaction) => {
        if (transaction instanceof Transaction) {
          transaction.partialSign(keypair);
        } else {
          transaction.sign([keypair]);
        }
        return transaction;
      });
    },
  };
}

function readLocalWallets(): Partial<Record<Actor, Keypair>> {
  try {
    const raw = JSON.parse(import.meta.env.VITE_DEMO_WALLETS ?? '{}') as Record<
      string,
      number[]
    >;
    return Object.fromEntries(
      actors.flatMap((actor) =>
        raw[actor]
          ? [[actor, Keypair.fromSecretKey(Uint8Array.from(raw[actor]))]]
          : [],
      ),
    ) as Partial<Record<Actor, Keypair>>;
  } catch {
    return {};
  }
}

function extractSignature(error: unknown): TransactionSignature | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const record = error as {
    signature?: unknown;
    transactionSignature?: unknown;
    message?: unknown;
  };
  const direct = record.signature ?? record.transactionSignature;
  if (typeof direct === 'string') return direct;
  if (typeof record.message === 'string') {
    return record.message.match(/[1-9A-HJ-NP-Za-km-z]{80,90}/)?.[0];
  }
  return undefined;
}

function expectedMatches(
  expected: ExpectedResult,
  succeeded: boolean,
  errorCode?: string,
): boolean {
  if (expected.kind === 'success') return succeeded;
  return !succeeded && errorCode === expected.programError;
}

export function useDemo() {
  const [manifest, setManifest] = useState<DemoManifest>();
  const [programLive, setProgramLive] = useState(false);
  const [results, setResults] = useState<StepResult[]>([]);
  const [completed, setCompleted] = useState<Record<string, boolean>>({});
  const [balances, setBalances] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [activeOrderId, setActiveOrderId] = useState(0n);
  const [nextOrderId, setNextOrderId] = useState(0n);
  const [permissionRevision, setPermissionRevision] = useState(1n);
  const [shopReady, setShopReady] = useState(false);
  const wallets = useMemo(readLocalWallets, []);
  const scenario = useMemo(createScenario, []);
  const publicKeys = useMemo(() => {
    if (!actors.every((actor) => wallets[actor])) return undefined;
    return Object.fromEntries(
      actors.map((actor) => [actor, wallets[actor]!.publicKey]),
    ) as Record<Actor, PublicKey>;
  }, [wallets]);

  useEffect(() => {
    let active = true;
    void fetch('/deployments/devnet.json')
      .then((response) => {
        if (!response.ok) throw new Error('Manifest chưa được seed.');
        return response.json() as Promise<DemoManifest>;
      })
      .then(async (data) => {
        const programAccount = await connection.getAccountInfo(PROGRAM_ID);
        if (active) {
          setManifest(data);
          setProgramLive(programAccount?.executable === true);
        }
      })
      .catch(() => {
        if (active) setManifest(undefined);
      });
    return () => {
      active = false;
    };
  }, []);

  const ready =
    manifest?.cluster === 'devnet' &&
    manifest.programId === PROGRAM_ID.toBase58() &&
    publicKeys !== undefined &&
    programLive;

  const refreshBalances = useCallback(
    async (orderId = activeOrderId) => {
      if (!manifest || !publicKeys) return;
      const mint = new PublicKey(manifest.mint);
      const addresses = deriveAddresses(
        publicKeys.owner,
        mint,
        publicKeys.support,
        orderId,
      );
      const balancesByName: Record<string, string> = {};
      const payerAta = getAssociatedTokenAddressSync(mint, publicKeys.payer);
      const supportAta = getAssociatedTokenAddressSync(
        mint,
        publicKeys.support,
      );
      const sharedAta = getAssociatedTokenAddressSync(
        mint,
        publicKeys.sharedWallet,
      );
      const accountAddresses: Record<string, PublicKey> = {
        customer: payerAta,
        vault: addresses.vault,
        support: supportAta,
        sharedWallet: sharedAta,
      };
      for (const [name, address] of Object.entries(accountAddresses)) {
        try {
          balancesByName[name] =
            (await connection.getTokenAccountBalance(address)).value
              .uiAmountString ?? '0';
        } catch {
          balancesByName[name] = '0';
        }
      }
      setBalances(balancesByName);
    },
    [activeOrderId, manifest, publicKeys],
  );

  const sendStep = useCallback(
    async (step: ScenarioStep, orderId = activeOrderId) => {
      if (!ready || !manifest || !publicKeys) {
        throw new Error(
          'Cần manifest, bốn ví local và program đã deploy trên devnet.',
        );
      }
      const mint = new PublicKey(manifest.mint);
      const walletKey = wallets[step.actor];
      if (!walletKey) throw new Error(`Thiếu khóa ví ${step.actor}.`);
      const provider = new AnchorProvider(connection, walletFor(walletKey), {
        commitment: 'confirmed',
        preflightCommitment: 'confirmed',
      });
      const program = client(provider);
      const instructions = await step.build({
        program,
        mint,
        wallets: publicKeys,
        orderId,
        permissionRevision,
      });
      const transaction = new Transaction().add(...instructions);
      const additionalSigners = step.additionalSigners.flatMap((actor) => {
        const key = wallets[actor];
        return key ? [key] : [];
      });
      const signature = await provider.sendAndConfirm(
        transaction,
        additionalSigners,
        {
          skipPreflight: step.skipPreflight,
          commitment: 'confirmed',
          preflightCommitment: 'confirmed',
        },
      );
      return signature;
    },
    [activeOrderId, manifest, permissionRevision, publicKeys, ready, wallets],
  );

  const runStep = useCallback(
    async (step: ScenarioStep) => {
      setBusy(true);
      let result: StepResult;
      try {
        const orderId = step.id === 'pay-order' ? nextOrderId : activeOrderId;
        const signature = await sendStep(step, orderId);
        result = {
          id: step.id,
          label: step.label,
          expected: step.expected,
          succeeded: true,
          message:
            step.id === 'old-way-transfer'
              ? 'Giao dịch thường thành công — shop mất 100 DemoUSD.'
              : 'Giao dịch được xác nhận trên devnet.',
          signature,
          matchesExpectation: expectedMatches(step.expected, true),
        };
        if (step.id === 'create-shop') setShopReady(true);
        if (step.id === 'pay-order') {
          setActiveOrderId(nextOrderId);
          setNextOrderId(nextOrderId + 1n);
        }
        if (step.id === 'revoke-support') {
          setPermissionRevision(permissionRevision + 1n);
        }
      } catch (error) {
        const errorCode = programErrorCode(error);
        result = {
          id: step.id,
          label: step.label,
          expected: step.expected,
          succeeded: false,
          errorCode,
          message: errorMessage(error),
          signature: extractSignature(error),
          matchesExpectation: expectedMatches(step.expected, false, errorCode),
        };
      }
      setResults((previous) => [result, ...previous]);
      setCompleted((previous) => ({ ...previous, [step.id]: true }));
      await refreshBalances(
        step.id === 'pay-order' ? nextOrderId : activeOrderId,
      );
      setBusy(false);
      return result;
    },
    [activeOrderId, nextOrderId, permissionRevision, refreshBalances, sendStep],
  );

  const runOldWay = useCallback(async () => {
    const step = scenario.find(({ id }) => id === 'old-way-transfer');
    if (step) await runStep(step);
  }, [runStep, scenario]);

  const reset = useCallback(async () => {
    if (!shopReady || nextOrderId === 0n || !manifest || !publicKeys) return;
    setBusy(true);
    let signature: string | undefined;
    if (
      results.some(({ id, succeeded }) => id === 'revoke-support' && succeeded)
    ) {
      try {
        const provider = new AnchorProvider(
          connection,
          walletFor(wallets.owner!),
          { commitment: 'confirmed', preflightCommitment: 'confirmed' },
        );
        const program = client(provider);
        const instruction = await buildSetSupport(
          program,
          publicKeys.owner,
          new PublicKey(manifest.mint),
          publicKeys.support,
          true,
          parseAmount('30'),
          permissionRevision,
        );
        signature = await provider.sendAndConfirm(
          new Transaction().add(instruction),
          [],
          {
            commitment: 'confirmed',
            preflightCommitment: 'confirmed',
          },
        );
        setPermissionRevision(permissionRevision + 1n);
        setResults((previous) => [
          {
            id: 'reset-permission',
            label: 'Đặt lại: Mai bật lại quyền support',
            expected: { kind: 'success' },
            succeeded: true,
            message: 'Giao dịch được xác nhận trên devnet.',
            signature,
            matchesExpectation: true,
          },
          ...previous,
        ]);
      } catch (error) {
        setResults((previous) => [
          {
            id: 'reset-permission',
            label: 'Đặt lại: bật lại quyền support',
            expected: { kind: 'success' },
            succeeded: false,
            errorCode: programErrorCode(error),
            message: errorMessage(error),
            signature: extractSignature(error),
            matchesExpectation: false,
          },
          ...previous,
        ]);
        setBusy(false);
        return;
      }
    }
    setCompleted({ 'create-shop': true });
    setBusy(false);
    await refreshBalances();
  }, [
    manifest,
    permissionRevision,
    publicKeys,
    refreshBalances,
    results,
    shopReady,
    nextOrderId,
    wallets.owner,
  ]);

  return {
    manifest,
    ready,
    busy,
    scenario,
    results,
    completed,
    balances,
    shopReady,
    nextOrderId,
    runStep,
    runOldWay,
    refreshBalances,
    reset,
  };
}
