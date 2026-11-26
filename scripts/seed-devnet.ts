import { mkdir, readFile, writeFile } from 'node:fs/promises';
import {
  Connection,
  Keypair,
  clusterApiUrl,
  LAMPORTS_PER_SOL,
  PublicKey,
  sendAndConfirmTransaction,
  SystemProgram,
  Transaction,
} from '@solana/web3.js';
import {
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  TOKEN_PROGRAM_ID,
} from '@solana/spl-token';
const connection = new Connection(clusterApiUrl('devnet'), 'confirmed');
const secret = JSON.parse(
  await readFile('keys/devnet-deployer.json', 'utf8'),
) as number[];
const deployer = Keypair.fromSecretKey(Uint8Array.from(secret));
await mkdir('keys', { recursive: true });
await mkdir('deployments', { recursive: true });
const loadWallets = async () => {
  try {
    return JSON.parse(
      await readFile('keys/demo-wallets.json', 'utf8'),
    ) as Record<string, number[]>;
  } catch {
    return {};
  }
};
const raw = await loadWallets();
const wallets: Record<string, Keypair> = {};
for (const name of ['funder', 'payer', 'sharedWallet'])
  wallets[name] = raw[name]
    ? Keypair.fromSecretKey(Uint8Array.from(raw[name]))
    : Keypair.generate();
const mintKey = raw.mint
  ? Keypair.fromSecretKey(Uint8Array.from(raw.mint))
  : Keypair.generate();
await writeFile(
  'keys/demo-wallets.json',
  JSON.stringify(
    Object.fromEntries([
      ...Object.entries(wallets).map(([n, k]) => [n, [...k.secretKey]]),
      ['mint', [...mintKey.secretKey]],
    ]),
    null,
    2,
  ) + '\n',
  { mode: 0o600 },
);
const depPath = 'deployments/devnet.json';
let deployment: any = {};
try {
  deployment = JSON.parse(await readFile(depPath, 'utf8'));
} catch {}
let mint: PublicKey;
if (deployment.mint) {
  mint = new PublicKey(deployment.mint);
  if (!(await connection.getAccountInfo(mint)))
    throw new Error('Mint ghi trong manifest không tồn tại trên devnet.');
} else {
  mint = mintKey.publicKey;
  if (!(await connection.getAccountInfo(mint)))
    // createMint(connection, payer, mintAuthority, freezeAuthority, decimals, keypair, ...):
    // mint nằm ở địa chỉ của mintKey; deployer giữ quyền mint để nạp DemoUSD cho ví demo.
    await createMint(
      connection,
      deployer,
      deployer.publicKey,
      null,
      6,
      mintKey,
      { commitment: 'confirmed' },
      TOKEN_PROGRAM_ID,
    );
}
for (const [name, wallet] of Object.entries(wallets)) {
  const bal = await connection.getBalance(wallet.publicKey);
  if (name === 'funder' && bal < 0.2 * LAMPORTS_PER_SOL) {
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: deployer.publicKey,
        toPubkey: wallet.publicKey,
        lamports: 0.5 * LAMPORTS_PER_SOL,
      }),
    );
    await sendAndConfirmTransaction(connection, tx, [deployer]);
    continue;
  }
  if (name === 'funder') continue;
  if (bal < 0.02 * LAMPORTS_PER_SOL) {
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: deployer.publicKey,
        toPubkey: wallet.publicKey,
        lamports: 0.03 * LAMPORTS_PER_SOL,
      }),
    );
    await sendAndConfirmTransaction(connection, tx, [deployer]);
  }
}
for (const name of ['payer', 'sharedWallet']) {
  const w = wallets[name];
  const ata = await getOrCreateAssociatedTokenAccount(
    connection,
    deployer,
    mint,
    w.publicKey,
  );
  const target = 1_000_000_000n;
  if (ata.amount < target)
    await mintTo(
      connection,
      deployer,
      mint,
      ata.address,
      deployer,
      target - ata.amount,
    );
}
await writeFile(
  depPath,
  JSON.stringify(
    {
      cluster: 'devnet',
      programId: 'HPQs6iKJhxffEqymYxcXoE2MGV3zm1CrD7kGkCF6Naux',
      mint: mint.toBase58(),
      wallets: Object.fromEntries(
        Object.entries(wallets).map(([n, k]) => [n, k.publicKey.toBase58()]),
      ),
    },
    null,
    2,
  ) + '\n',
);
await mkdir('apps/web/public/deployments', { recursive: true });
await writeFile(
  'apps/web/public/deployments/devnet.json',
  JSON.stringify(
    {
      cluster: 'devnet',
      programId: 'HPQs6iKJhxffEqymYxcXoE2MGV3zm1CrD7kGkCF6Naux',
      mint: mint.toBase58(),
      wallets: Object.fromEntries(
        Object.entries(wallets).map(([n, k]) => [n, k.publicKey.toBase58()]),
      ),
    },
    null,
    2,
  ) + '\n',
);
console.log(
  `Seed sẵn sàng. Mint ${mint.toBase58()}; địa chỉ public đã ghi vào ${depPath}.`,
);
