import { AnchorProvider, Program, type Idl } from '@anchor-lang/core';
import BN from 'bn.js';
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
} from '@solana/web3.js';
import idlJson from './generated/refund_desk.json' with { type: 'json' };

export const IDL = idlJson as Idl;
export const PROGRAM_ID = new PublicKey(
  (idlJson as { address: string }).address,
);
export const DECIMALS = 6;
export const SCALE = 1_000_000n;
export const toBN = (value: bigint) => new BN(value.toString());
export function parseAmount(value: string): bigint {
  if (!/^\d+(\.\d{1,6})?$/.test(value))
    throw new Error('Nhập số tiền dương, tối đa 6 chữ số thập phân.');
  const [whole, fraction = ''] = value.split('.');
  const amount =
    BigInt(whole) * SCALE + BigInt((fraction + '000000').slice(0, 6));
  if (amount <= 0n) throw new Error('Số tiền phải lớn hơn 0.');
  return amount;
}
export const formatAmount = (n: bigint) =>
  `${n / SCALE}.${(n % SCALE).toString().padStart(6, '0')}`;
export function deriveAddresses(
  owner: PublicKey,
  mint: PublicKey,
  support: PublicKey,
  orderId: bigint,
) {
  const [shop] = PublicKey.findProgramAddressSync(
    [Buffer.from('shop'), owner.toBuffer(), mint.toBuffer()],
    PROGRAM_ID,
  );
  const [permission] = PublicKey.findProgramAddressSync(
    [Buffer.from('support'), shop.toBuffer(), support.toBuffer()],
    PROGRAM_ID,
  );
  const [order] = PublicKey.findProgramAddressSync(
    [Buffer.from('order'), shop.toBuffer(), u64le(orderId)],
    PROGRAM_ID,
  );
  const [vault] = PublicKey.findProgramAddressSync(
    [Buffer.from('vault'), order.toBuffer()],
    PROGRAM_ID,
  );
  return { shop, permission, order, vault };
}
export const u64le = (n: bigint) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n);
  return b;
};
export const ata = (wallet: PublicKey, mint: PublicKey) =>
  getAssociatedTokenAddressSync(
    mint,
    wallet,
    false,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );
export function client(provider: AnchorProvider): Program {
  return new Program(IDL, provider);
}

type IdlInstructionBuilder = {
  accounts(accounts: Record<string, PublicKey>): {
    instruction(): Promise<TransactionInstruction>;
  };
};
type IdlMethods = Record<string, (...args: unknown[]) => IdlInstructionBuilder>;

function idlMethods(program: Program): IdlMethods {
  // Program<Idl> không suy ra tên instruction có kiểu cụ thể; cast chỉ nằm ở ranh giới IDL động.
  return (program as unknown as { methods: IdlMethods }).methods;
}

export async function instructions(
  program: Program,
  name: string,
  args: unknown[],
  accounts: Record<string, PublicKey>,
): Promise<TransactionInstruction> {
  const encodedArgs = args.map((value) =>
    typeof value === 'bigint' ? toBN(value) : value,
  );
  return idlMethods(program)
    [name](...encodedArgs)
    .accounts(accounts)
    .instruction();
}

export const buildCreateShop = (
  program: Program,
  owner: PublicKey,
  mint: PublicKey,
  windowSecs: number,
) =>
  instructions(program, 'createShop', [windowSecs], {
    owner,
    shop: deriveAddresses(owner, mint, owner, 0n).shop,
    mint,
    tokenProgram: TOKEN_PROGRAM_ID,
    systemProgram: SystemProgram.programId,
  });

export const buildAddSupport = (
  program: Program,
  owner: PublicKey,
  mint: PublicKey,
  support: PublicKey,
  quota: bigint,
) => {
  const addresses = deriveAddresses(owner, mint, support, 0n);
  return instructions(program, 'addSupport', [support, quota], {
    owner,
    shop: addresses.shop,
    permission: addresses.permission,
    systemProgram: SystemProgram.programId,
  });
};

export const buildSetSupport = (
  program: Program,
  owner: PublicKey,
  mint: PublicKey,
  support: PublicKey,
  active: boolean,
  quota: bigint,
  revision: bigint,
) => {
  const addresses = deriveAddresses(owner, mint, support, 0n);
  return instructions(program, 'setSupport', [active, quota, revision], {
    owner,
    shop: addresses.shop,
    permission: addresses.permission,
  });
};

export const buildPayOrder = (
  program: Program,
  payer: PublicKey,
  owner: PublicKey,
  mint: PublicKey,
  id: bigint,
  amount: bigint,
) => {
  const addresses = deriveAddresses(owner, mint, payer, id);
  return instructions(program, 'payOrder', [id, amount], {
    payer,
    shop: addresses.shop,
    order: addresses.order,
    vault: addresses.vault,
    payerToken: ata(payer, mint),
    mint,
    tokenProgram: TOKEN_PROGRAM_ID,
    systemProgram: SystemProgram.programId,
  });
};

export const buildRefund = (
  program: Program,
  support: PublicKey,
  owner: PublicKey,
  mint: PublicKey,
  payer: PublicKey,
  id: bigint,
  amount: bigint,
  refunded: bigint,
  revision: bigint,
  destination: PublicKey,
) => {
  const addresses = deriveAddresses(owner, mint, support, id);
  return instructions(program, 'refund', [amount, refunded, revision], {
    support,
    shop: addresses.shop,
    permission: addresses.permission,
    order: addresses.order,
    vault: addresses.vault,
    payerToken: destination,
    mint,
    tokenProgram: TOKEN_PROGRAM_ID,
  });
};

export const buildSettle = (
  program: Program,
  owner: PublicKey,
  mint: PublicKey,
  orderId: bigint,
  merchantToken: PublicKey,
) => {
  const addresses = deriveAddresses(owner, mint, owner, orderId);
  return instructions(program, 'settle', [], {
    shop: addresses.shop,
    order: addresses.order,
    vault: addresses.vault,
    merchantToken,
    mint,
    tokenProgram: TOKEN_PROGRAM_ID,
  });
};

export const buildCloseOrder = (
  program: Program,
  owner: PublicKey,
  mint: PublicKey,
  orderId: bigint,
  payer: PublicKey,
  merchantToken: PublicKey,
) => {
  const addresses = deriveAddresses(owner, mint, owner, orderId);
  return instructions(program, 'closeOrder', [], {
    shop: addresses.shop,
    order: addresses.order,
    vault: addresses.vault,
    rentRecipient: payer,
    merchantToken,
    mint,
    tokenProgram: TOKEN_PROGRAM_ID,
  });
};

export async function readAccount(
  program: Program,
  kind: 'shop' | 'permission' | 'order',
  address: PublicKey,
) {
  const accountName = kind === 'permission' ? 'supportPermission' : kind;
  const accounts = (
    program as unknown as {
      account: Record<string, { fetch(address: PublicKey): Promise<unknown> }>;
    }
  ).account;
  return accounts[accountName].fetch(address);
}

export function programErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const record = error as {
    message?: unknown;
    logs?: unknown;
    errorCode?: { code?: unknown };
    error?: { errorCode?: { code?: unknown } };
  };
  const directCode = record.errorCode?.code ?? record.error?.errorCode?.code;
  if (typeof directCode === 'string') return directCode;
  const text = [
    typeof record.message === 'string' ? record.message : '',
    Array.isArray(record.logs) ? record.logs.join('\n') : '',
  ].join('\n');
  return text.match(/Error Code:\s*([A-Za-z0-9_]+)/)?.[1];
}

export function decodeProgramError(
  error: unknown,
  logs?: string[] | null,
): { name?: string; code?: number } {
  const idlErrors =
    (IDL as Idl & { errors?: { code: number; name: string }[] }).errors ?? [];
  const visit = (value: unknown): number | undefined => {
    if (typeof value !== 'object' || value === null) return undefined;
    if (Array.isArray(value)) {
      for (const item of value) {
        const code = visit(item);
        if (code !== undefined) return code;
      }
      return undefined;
    }
    for (const [key, nested] of Object.entries(value)) {
      if (key === 'Custom' && typeof nested === 'number') return nested;
      const code = visit(nested);
      if (code !== undefined) return code;
    }
    return undefined;
  };
  const code = visit(error);
  if (code !== undefined) {
    const known = idlErrors.find((entry) => entry.code === code);
    if (known) return { name: known.name, code };
  }
  const logText = [...(logs ?? [])].join('\n');
  const name = logText.match(/Error Code:\s*([A-Za-z0-9_]+)/)?.[1];
  const known = idlErrors.find((entry) => entry.name === name);
  return name
    ? {
        name,
        ...(known ? { code: known.code } : code === undefined ? {} : { code }),
      }
    : code === undefined
      ? {}
      : { code };
}

export function errorMessage(error: unknown): string {
  const s = error instanceof Error ? error.message : String(error);
  const known: Record<string, string> = {
    InvalidAmount: 'Số tiền phải lớn hơn 0 và đúng số chữ số thập phân.',
    InvalidRefundWindow: 'Thời gian hoàn phải từ 60 giây đến 7 ngày.',
    UnsupportedTokenProgram: 'Bản demo chỉ nhận SPL Token classic.',
    UnsupportedMint: 'Mint này không đáp ứng cấu hình token của bản demo.',
    WrongMint: 'Token không khớp token đã chốt cho shop.',
    WrongShop: 'Đơn hoặc quyền support thuộc shop khác.',
    WrongAuthority: 'Ví này không có quyền thực hiện thao tác.',
    WrongPayerTokenAccount: 'Tài khoản thanh toán không thuộc ví đang trả.',
    WrongRefundDestination: 'Chỉ được hoàn về đúng ví khách đã thanh toán.',
    WrongMerchantDestination:
      'Phần settle phải chuyển vào token account của chủ shop.',
    InvalidVault: 'Vault không khớp đơn hoặc cấu hình bảo vệ tiền.',
    StaleOrderId:
      'Số đơn đã thay đổi; cần kiểm tra kết quả trước khi tạo đơn khác.',
    RefundWindowClosed: 'Đơn đã hết thời gian được hoàn.',
    RefundWindowOpen: 'Tiền vẫn đang trong thời gian bảo vệ hoàn.',
    PermissionRevoked: 'Chủ shop đã thu hồi quyền này.',
    StalePermission: 'Quyền vừa thay đổi; tải lại trước khi ký lại.',
    StaleRefundState:
      'Đơn đã có lần hoàn khác; yêu cầu cũ không được thực hiện lại.',
    OrderLimitExceeded: 'Số hoàn vượt phần còn lại của đơn.',
    QuotaExceeded: 'Số hoàn vượt hạn mức còn lại trong ngày UTC.',
    AlreadySettled: 'Đơn đã được settle.',
    OrderNotSettled: 'Cần settle trước khi đóng đơn và thu rent.',
    ArithmeticOverflow: 'Giá trị vượt phạm vi xử lý an toàn.',
    VaultBalanceMismatch:
      'Số dư vault không khớp nghĩa vụ của đơn; thao tác đã dừng.',
    ClockRegression:
      'Thời gian on-chain không phù hợp trạng thái đã lưu; thử lại sau.',
    UnsupportedAccountVersion: 'Client chưa hỗ trợ phiên bản account này.',
    InvalidAccountDiscriminator: 'Account không đúng loại hoặc chưa được tạo.',
    AccountNotInitialized: 'Account chưa được khởi tạo.',
    AccountDidNotDeserialize:
      'Account không đúng cấu trúc chương trình mong đợi.',
    ConstraintSeeds: 'Địa chỉ account không khớp PDA mong đợi.',
  };
  for (const [k, v] of Object.entries(known)) if (s.includes(k)) return v;
  if (/insufficient funds/i.test(s))
    return 'Ví không đủ SOL để trả phí hoặc rent.';
  if (/timeout|429|fetch|network/i.test(s))
    return 'RPC devnet đang bận hoặc mất kết nối; trạng thái chưa được xác nhận.';
  return 'Giao dịch bị từ chối. Kiểm tra trạng thái on-chain rồi thử lại.';
}
