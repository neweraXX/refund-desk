import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  decodeProgramError,
  parseAmount,
  programErrorCode,
  PROGRAM_ID,
} from '@refund-desk/sdk';
import {
  createScenario,
  type Actor,
  type ExpectedResult,
  type ScenarioStep,
} from './scenario';
import { createDemoSession, type DemoSession } from './session';
import type { StoryBalanceSnapshot } from './story';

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
  failureKind?: 'on-chain' | 'simulation' | 'rpc';
  matchesExpectation: boolean;
};

type RunContext = {
  orderId: bigint;
  permissionRevision: bigint;
  wallets: WalletSet;
  publicKeys: PublicKeySet;
};

class StepFailure extends Error {
  constructor(
    message: string,
    readonly failureKind: 'on-chain' | 'simulation' | 'rpc',
    readonly signature?: TransactionSignature,
    readonly errorCode?: string,
  ) {
    super(message);
  }
}

const connection = new Connection('https://api.devnet.solana.com', 'confirmed');
const actors: Actor[] = ['owner', 'support', 'payer', 'sharedWallet'];
type LocalActor = 'funder' | 'payer' | 'sharedWallet';
type WalletSet = Partial<Record<Actor | 'funder', Keypair>>;
type PublicKeySet = Record<Actor, PublicKey>;

/**
 * Hỏi trạng thái giao dịch tới ~30 giây.
 * Trả về: null = thành công, object = lỗi on-chain, undefined = vẫn chưa thấy trên chain.
 */
async function pollSignatureStatus(
  signature: TransactionSignature,
): Promise<unknown> {
  for (let attempt = 0; attempt < 15; attempt += 1) {
    try {
      const { value } = await connection.getSignatureStatuses([signature], {
        searchTransactionHistory: true,
      });
      const status = value[0];
      if (
        status &&
        (status.confirmationStatus === 'confirmed' ||
          status.confirmationStatus === 'finalized')
      ) {
        return status.err ?? null;
      }
    } catch {
      // RPC bận: thử lại ở vòng sau.
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return undefined;
}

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

function readLocalWallets(): Partial<Record<LocalActor, Keypair>> {
  try {
    const raw = JSON.parse(import.meta.env.VITE_DEMO_WALLETS ?? '{}') as Record<
      string,
      number[]
    >;
    return Object.fromEntries(
      (['funder', 'payer', 'sharedWallet'] as const).flatMap((actor) =>
        raw[actor]
          ? [[actor, Keypair.fromSecretKey(Uint8Array.from(raw[actor]))]]
          : [],
      ),
    ) as Partial<Record<LocalActor, Keypair>>;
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
  const [balanceSnapshots, setBalanceSnapshots] = useState<
    Partial<Record<string, StoryBalanceSnapshot>>
  >({});
  const balancesRef = useRef<Record<string, string>>({});
  const hasBalanceBaseline = useRef(false);
  const [changedBalances, setChangedBalances] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [activeOrderId, setActiveOrderId] = useState(0n);
  const [nextOrderId, setNextOrderId] = useState(0n);
  const [permissionRevision, setPermissionRevision] = useState(1n);
  const [shopReady, setShopReady] = useState(false);
  const [session, setSession] = useState<DemoSession>();
  const fixedWallets = useMemo(readLocalWallets, []);
  const wallets = useMemo<WalletSet>(
    () => ({
      ...fixedWallets,
      owner: session?.owner,
      support: session?.support,
    }),
    [fixedWallets, session],
  );
  const scenario = useMemo(createScenario, []);
  const publicKeys = useMemo<PublicKeySet | undefined>(() => {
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
    Boolean(
      fixedWallets.funder && fixedWallets.payer && fixedWallets.sharedWallet,
    ) &&
    programLive;

  const refreshBalances = useCallback(
    async (orderId = activeOrderId, keySet = publicKeys) => {
      if (!manifest || !keySet) return undefined;
      const mint = new PublicKey(manifest.mint);
      const addresses = deriveAddresses(
        keySet.owner,
        mint,
        keySet.support,
        orderId,
      );
      const balancesByName: Record<string, string> = {};
      const payerAta = getAssociatedTokenAddressSync(mint, keySet.payer);
      const supportAta = getAssociatedTokenAddressSync(mint, keySet.support);
      const sharedAta = getAssociatedTokenAddressSync(
        mint,
        keySet.sharedWallet,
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
      setChangedBalances(
        hasBalanceBaseline.current
          ? Object.keys(balancesByName).filter(
              (name) => balancesRef.current[name] !== balancesByName[name],
            )
          : [],
      );
      balancesRef.current = balancesByName;
      hasBalanceBaseline.current = true;
      setBalances(balancesByName);
      return balancesByName;
    },
    [activeOrderId, manifest, publicKeys],
  );

  const sendStep = useCallback(
    async (
      step: ScenarioStep,
      orderId = activeOrderId,
      walletSet = wallets,
      keySet = publicKeys,
      revision = permissionRevision,
    ) => {
      if (!ready || !manifest || !keySet) {
        throw new Error(
          'Cần manifest, funder/payer/sharedWallet local và program đã deploy trên devnet.',
        );
      }
      const mint = new PublicKey(manifest.mint);
      if (step.id === 'old-way-transfer') {
        const sharedAta = getAssociatedTokenAddressSync(
          mint,
          keySet.sharedWallet,
        );
        let available = 0n;
        try {
          available = BigInt(
            (await connection.getTokenAccountBalance(sharedAta)).value.amount,
          );
        } catch {
          // Missing shared wallet ATA is the same as an empty shared wallet.
        }
        if (available < parseAmount('100')) {
          throw new StepFailure(
            'Ví chung hết DemoUSD — chạy make seed-devnet.',
            'simulation',
          );
        }
      }
      const walletKey = walletSet[step.actor];
      if (!walletKey) throw new Error(`Thiếu khóa ví ${step.actor}.`);
      const provider = new AnchorProvider(connection, walletFor(walletKey), {
        commitment: 'confirmed',
        preflightCommitment: 'confirmed',
      });
      const program = client(provider);
      const instructions = await step.build({
        program,
        mint,
        wallets: keySet,
        orderId,
        permissionRevision: revision,
      });
      const transaction = new Transaction().add(...instructions);
      const additionalSigners = step.additionalSigners.flatMap((actor) => {
        const key = walletSet[actor];
        return key ? [key] : [];
      });
      const { blockhash, lastValidBlockHeight } =
        await connection.getLatestBlockhash('confirmed');
      transaction.feePayer = walletKey.publicKey;
      transaction.recentBlockhash = blockhash;
      if (additionalSigners.length)
        transaction.partialSign(...additionalSigners);
      const signed = await walletFor(walletKey).signTransaction(transaction);
      let signature: TransactionSignature;
      try {
        signature = await connection.sendRawTransaction(signed.serialize(), {
          skipPreflight: step.skipPreflight,
          preflightCommitment: 'confirmed',
        });
      } catch (error) {
        const message = errorMessage(error);
        const simulation =
          /simulation|instruction error|custom program error/i.test(
            error instanceof Error ? error.message : String(error),
          );
        throw new StepFailure(
          simulation
            ? `Simulation/preflight thất bại: ${message}`
            : `Lỗi mạng/RPC khi gửi giao dịch: ${message}`,
          simulation ? 'simulation' : 'rpc',
        );
      }
      let confirmedErr: unknown = null;
      try {
        const confirmation = await connection.confirmTransaction(
          { signature, blockhash, lastValidBlockHeight },
          'confirmed',
        );
        confirmedErr = confirmation.value.err;
      } catch (error) {
        // RPC công khai đôi khi ném lỗi khi xác nhận dù giao dịch đã lên chain.
        // Đã có chữ ký → hỏi lại trạng thái thật trước khi kết luận là lỗi mạng.
        const status = await pollSignatureStatus(signature);
        if (status === undefined) {
          throw new StepFailure(
            `Lỗi mạng/RPC khi xác nhận giao dịch: ${errorMessage(error)}`,
            'rpc',
            signature,
          );
        }
        confirmedErr = status;
      }
      if (confirmedErr) {
        const confirmation = { value: { err: confirmedErr } };
        let decoded = decodeProgramError(confirmation.value.err);
        if (!decoded.name) {
          try {
            const transactionDetails = await connection.getTransaction(
              signature,
              {
                commitment: 'confirmed',
                maxSupportedTransactionVersion: 0,
              },
            );
            decoded = decodeProgramError(
              confirmation.value.err,
              transactionDetails?.meta?.logMessages,
            );
          } catch {
            // Chữ ký vẫn được giữ lại dù RPC không trả được transaction/logs.
          }
        }
        const code =
          decoded.name ?? (decoded.code ? `Custom${decoded.code}` : undefined);
        throw new StepFailure(
          code
            ? errorMessage(new Error(`Error Code: ${code}`))
            : errorMessage(confirmation.value.err),
          'on-chain',
          signature,
          code,
        );
      }
      return signature;
    },
    [activeOrderId, manifest, permissionRevision, publicKeys, ready, wallets],
  );

  const runStep = useCallback(
    async (step: ScenarioStep, runContext?: RunContext) => {
      setBusy(true);
      let result: StepResult;
      try {
        const orderId =
          runContext?.orderId ??
          (step.id === 'pay-order' ? nextOrderId : activeOrderId);
        const revision = runContext?.permissionRevision ?? permissionRevision;
        const signature = await sendStep(
          step,
          orderId,
          runContext?.wallets ?? wallets,
          runContext?.publicKeys ?? publicKeys,
          revision,
        );
        result = {
          id: step.id,
          label: step.label,
          expected: step.expected,
          succeeded: true,
          message:
            step.id === 'old-way-transfer'
              ? 'Tuấn lấy được 100; tiền đã rời ví chung của shop.'
              : step.id === 'refund-20'
                ? 'Khách nhận lại 20; két còn 80.'
                : step.id === 'revoke-support'
                  ? 'Mai đã thu hồi quyền hoàn tiền của Tuấn.'
                  : 'Đã ghi nhận trên Solana.',
          signature,
          matchesExpectation: expectedMatches(step.expected, true),
        };
        if (step.id === 'create-shop') setShopReady(true);
        if (step.id === 'pay-order') {
          const paidOrderId = runContext?.orderId ?? nextOrderId;
          setActiveOrderId(paidOrderId);
          setNextOrderId(paidOrderId + 1n);
        }
        if (step.id === 'revoke-support') {
          setPermissionRevision(revision + 1n);
        }
      } catch (error) {
        const failure = error instanceof StepFailure ? error : undefined;
        const errorCode = failure?.errorCode ?? programErrorCode(error);
        result = {
          id: step.id,
          label: step.label,
          expected: step.expected,
          succeeded: false,
          errorCode,
          message: failure?.message ?? errorMessage(error),
          signature: failure?.signature ?? extractSignature(error),
          failureKind: failure?.failureKind,
          matchesExpectation: expectedMatches(step.expected, false, errorCode),
        };
      }
      setResults((previous) => [result, ...previous]);
      setCompleted((previous) => ({ ...previous, [step.id]: true }));
      const balanceSnapshot = await refreshBalances(
        step.id === 'pay-order'
          ? (runContext?.orderId ?? nextOrderId)
          : (runContext?.orderId ?? activeOrderId),
        runContext?.publicKeys ?? publicKeys,
      );
      if (balanceSnapshot) {
        setBalanceSnapshots((previous) => ({
          ...previous,
          [step.id]: {
            customer: Number(balanceSnapshot.customer ?? 0),
            vault: Number(balanceSnapshot.vault ?? 0),
            support: Number(balanceSnapshot.support ?? 0),
            sharedWallet: Number(balanceSnapshot.sharedWallet ?? 0),
          },
        }));
      }
      setBusy(false);
      return result;
    },
    [
      activeOrderId,
      nextOrderId,
      permissionRevision,
      publicKeys,
      refreshBalances,
      sendStep,
      wallets,
    ],
  );

  const runOldWay = useCallback(async () => {
    const step = scenario.find(({ id }) => id === 'old-way-transfer');
    if (step) await runStep(step);
  }, [runStep, scenario]);

  const startDemo = useCallback(async (): Promise<DemoSession | undefined> => {
    const funder = fixedWallets.funder;
    if (!ready || !manifest || !funder) return undefined;
    setBusy(true);
    const newSession = createDemoSession(funder.publicKey);
    const nextWallets: WalletSet = {
      ...fixedWallets,
      owner: newSession.owner,
      support: newSession.support,
    };
    const nextPublicKeys = Object.fromEntries(
      actors.map((actor) => [actor, nextWallets[actor]!.publicKey]),
    ) as PublicKeySet;
    setSession(newSession);
    setResults([]);
    setCompleted({});
    setBalances({});
    setBalanceSnapshots({});
    balancesRef.current = {};
    hasBalanceBaseline.current = false;
    setShopReady(false);
    setActiveOrderId(0n);
    setNextOrderId(0n);
    setPermissionRevision(1n);

    try {
      const funderProvider = new AnchorProvider(connection, walletFor(funder), {
        commitment: 'confirmed',
        preflightCommitment: 'confirmed',
      });
      const fundingSignature = await funderProvider.sendAndConfirm(
        new Transaction().add(...newSession.fundingInstructions),
        [],
        { commitment: 'confirmed', preflightCommitment: 'confirmed' },
      );
      setResults([
        {
          id: 'fund-session-wallets',
          label: 'Funder nạp 0.01 SOL cho owner và support phiên mới',
          expected: { kind: 'success' },
          succeeded: true,
          message: 'Hai ví phiên đã được nạp SOL trên devnet.',
          signature: fundingSignature,
          matchesExpectation: true,
        },
      ]);
    } catch (error) {
      setResults([
        {
          id: 'fund-session-wallets',
          label: 'Funder nạp SOL cho phiên mới',
          expected: { kind: 'success' },
          succeeded: false,
          errorCode: programErrorCode(error),
          message: errorMessage(error),
          signature: extractSignature(error),
          failureKind: 'rpc',
          matchesExpectation: false,
        },
      ]);
      setBusy(false);
      return undefined;
    }

    const createShopStep = scenario.find(({ id }) => id === 'create-shop');
    let shopCreated = false;
    try {
      if (!createShopStep) throw new Error('Thiếu bước tạo shop.');
      const signature = await sendStep(
        createShopStep,
        0n,
        nextWallets,
        nextPublicKeys,
      );
      setShopReady(true);
      shopCreated = true;
      setCompleted({ 'create-shop': true });
      setResults((previous) => [
        {
          id: 'create-shop',
          label: createShopStep.label,
          expected: { kind: 'success' },
          succeeded: true,
          message: 'Shop đã tạo; Tuấn được cấp hạn mức hoàn 30 mỗi ngày.',
          signature,
          matchesExpectation: true,
        },
        ...previous,
      ]);
      await refreshBalances(0n, nextPublicKeys);
    } catch (error) {
      const failure = error instanceof StepFailure ? error : undefined;
      setResults((previous) => [
        {
          id: 'create-shop',
          label: createShopStep?.label ?? 'Tạo shop phiên mới',
          expected: { kind: 'success' },
          succeeded: false,
          errorCode: failure?.errorCode ?? programErrorCode(error),
          message: failure?.message ?? errorMessage(error),
          signature: failure?.signature ?? extractSignature(error),
          failureKind: failure?.failureKind ?? 'rpc',
          matchesExpectation: false,
        },
        ...previous,
      ]);
    }
    setBusy(false);
    return shopCreated ? newSession : undefined;
  }, [fixedWallets, manifest, ready, refreshBalances, scenario, sendStep]);

  const runAll = useCallback(async () => {
    const newSession = await startDemo();
    if (!newSession) return;
    const runContext: RunContext = {
      orderId: 0n,
      permissionRevision: 1n,
      wallets: {
        ...fixedWallets,
        owner: newSession.owner,
        support: newSession.support,
      },
      publicKeys: {
        owner: newSession.owner.publicKey,
        support: newSession.support.publicKey,
        payer: fixedWallets.payer!.publicKey,
        sharedWallet: fixedWallets.sharedWallet!.publicKey,
      },
    };
    for (const id of [
      'pay-order',
      'wrong-destination',
      'refund-20',
      'quota-exceeded',
      'revoke-support',
      'revoked-refund',
    ]) {
      const step = scenario.find((item) => item.id === id);
      if (!step) return;
      const result = await runStep(step, runContext);
      if (!result.matchesExpectation) return;
      if (id === 'pay-order') runContext.orderId = 0n;
      if (id === 'revoke-support') runContext.permissionRevision += 1n;
    }
    const oldWay = scenario.find(({ id }) => id === 'old-way-transfer');
    if (oldWay) await runStep(oldWay, runContext);
  }, [fixedWallets, runStep, scenario, startDemo]);

  // Không tự tạo phiên khi tải trang: mỗi phiên tiêu SOL của funder,
  // nên chỉ bắt đầu khi người dùng bấm nút (tránh bot/tải lại đốt quỹ).

  return {
    manifest,
    ready,
    busy,
    scenario,
    results,
    completed,
    balances,
    balanceSnapshots,
    changedBalances,
    shopReady,
    nextOrderId,
    runStep,
    runOldWay,
    runAll,
    refreshBalances,
    session,
    startDemo,
    reset: startDemo,
  };
}
