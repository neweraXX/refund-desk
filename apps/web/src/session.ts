import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  type TransactionInstruction,
} from '@solana/web3.js';

export type DemoSession = {
  owner: Keypair;
  support: Keypair;
  fundingInstructions: TransactionInstruction[];
};

export function createDemoSession(funder: PublicKey): DemoSession {
  const owner = Keypair.generate();
  const support = Keypair.generate();
  const lamports = 0.01 * LAMPORTS_PER_SOL;
  return {
    owner,
    support,
    fundingInstructions: [owner, support].map((wallet) =>
      SystemProgram.transfer({
        fromPubkey: funder,
        toPubkey: wallet.publicKey,
        lamports,
      }),
    ),
  };
}
