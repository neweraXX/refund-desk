use anchor_lang::{AccountDeserialize, InstructionData, ToAccountMetas};
use litesvm::LiteSVM;
use refund_desk::{
    errors::RefundDeskError,
    state::{Order, Shop, SupportPermission},
    ID as PROGRAM_ID,
};
use solana_sdk::program_pack::Pack;
use solana_sdk::{
    clock::Clock,
    instruction::{Instruction, InstructionError},
    pubkey::Pubkey,
    signature::{Keypair, Signer},
    transaction::{Transaction, TransactionError},
};
use solana_system_interface::instruction as system_instruction;
use spl_token_interface::{
    instruction as token_ix,
    state::{Account as TokenState, Mint},
};

pub const CLASSIC_TOKEN: Pubkey = spl_token::ID;
pub const SYSTEM_PROGRAM_ID: Pubkey = solana_system_interface::program::ID;

pub struct Env {
    pub svm: LiteSVM,
    pub owner: Keypair,
    pub payer: Keypair,
    pub support: Keypair,
    pub outsider: Keypair,
    pub mint: Keypair,
    pub owner_token: Keypair,
    pub payer_token: Keypair,
    pub support_token: Keypair,
    pub shop: Pubkey,
    pub permission: Pubkey,
}

pub fn program_bytes() -> Vec<u8> {
    std::fs::read("../../target/deploy/refund_desk.so").expect("build refund_desk.so before tests")
}

pub fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &PROGRAM_ID).0
}

impl Env {
    pub fn new() -> Self {
        let mut svm = LiteSVM::new();
        svm.add_program(PROGRAM_ID, &program_bytes()).unwrap();
        let owner = Keypair::new();
        let payer = Keypair::new();
        let support = Keypair::new();
        let outsider = Keypair::new();
        for key in [&owner, &payer, &support, &outsider] {
            svm.airdrop(&key.pubkey(), 5_000_000_000).unwrap();
        }
        let mint = Keypair::new();
        let owner_token = Keypair::new();
        let payer_token = Keypair::new();
        let support_token = Keypair::new();
        let rent_mint = svm.minimum_balance_for_rent_exemption(Mint::LEN);
        let rent_token = svm.minimum_balance_for_rent_exemption(TokenState::LEN);
        let setup = [
            system_instruction::create_account(
                &owner.pubkey(),
                &mint.pubkey(),
                rent_mint,
                Mint::LEN as u64,
                &CLASSIC_TOKEN,
            ),
            token_ix::initialize_mint(&CLASSIC_TOKEN, &mint.pubkey(), &owner.pubkey(), None, 6)
                .unwrap(),
            system_instruction::create_account(
                &owner.pubkey(),
                &owner_token.pubkey(),
                rent_token,
                TokenState::LEN as u64,
                &CLASSIC_TOKEN,
            ),
            token_ix::initialize_account(
                &CLASSIC_TOKEN,
                &owner_token.pubkey(),
                &mint.pubkey(),
                &owner.pubkey(),
            )
            .unwrap(),
            system_instruction::create_account(
                &owner.pubkey(),
                &payer_token.pubkey(),
                rent_token,
                TokenState::LEN as u64,
                &CLASSIC_TOKEN,
            ),
            token_ix::initialize_account(
                &CLASSIC_TOKEN,
                &payer_token.pubkey(),
                &mint.pubkey(),
                &payer.pubkey(),
            )
            .unwrap(),
            system_instruction::create_account(
                &owner.pubkey(),
                &support_token.pubkey(),
                rent_token,
                TokenState::LEN as u64,
                &CLASSIC_TOKEN,
            ),
            token_ix::initialize_account(
                &CLASSIC_TOKEN,
                &support_token.pubkey(),
                &mint.pubkey(),
                &support.pubkey(),
            )
            .unwrap(),
            token_ix::mint_to(
                &CLASSIC_TOKEN,
                &mint.pubkey(),
                &payer_token.pubkey(),
                &owner.pubkey(),
                &[],
                1_000_000,
            )
            .unwrap(),
        ];
        Self::send_raw(
            &mut svm,
            &setup,
            &owner.pubkey(),
            &[&owner, &mint, &owner_token, &payer_token, &support_token],
        )
        .unwrap();
        let shop = pda(&[b"shop", owner.pubkey().as_ref(), mint.pubkey().as_ref()]);
        let permission = pda(&[b"support", shop.as_ref(), support.pubkey().as_ref()]);
        let mut env = Self {
            svm,
            owner,
            payer,
            support,
            outsider,
            mint,
            owner_token,
            payer_token,
            support_token,
            shop,
            permission,
        };
        env.set_time(1_800_000_000);
        let ix = Instruction {
            program_id: PROGRAM_ID,
            accounts: refund_desk::accounts::CreateShop {
                owner: env.owner.pubkey(),
                shop: env.shop,
                mint: env.mint.pubkey(),
                token_program: CLASSIC_TOKEN,
                system_program: SYSTEM_PROGRAM_ID,
            }
            .to_account_metas(None),
            data: refund_desk::instruction::CreateShop {
                refund_window_secs: 300,
            }
            .data(),
        };
        let owner_key = env.owner.pubkey();
        Self::send_raw(&mut env.svm, &[ix], &owner_key, &[&env.owner]).unwrap();
        env
    }

    pub fn send_raw(
        svm: &mut LiteSVM,
        ixs: &[Instruction],
        fee: &Pubkey,
        signers: &[&Keypair],
    ) -> Result<(), TransactionError> {
        let tx =
            Transaction::new_signed_with_payer(ixs, Some(fee), signers, svm.latest_blockhash());
        svm.send_transaction(tx)
            .map(|_| ())
            .map_err(|failure| failure.err)
    }
    pub fn send(
        &mut self,
        ixs: &[Instruction],
        signers: &[&Keypair],
        fee: &Pubkey,
    ) -> Result<(), TransactionError> {
        Self::send_raw(&mut self.svm, ixs, fee, signers)
    }
    pub fn send_owner(&mut self, ixs: &[Instruction]) -> Result<(), TransactionError> {
        let fee = self.owner.pubkey();
        Self::send_raw(&mut self.svm, ixs, &fee, &[&self.owner])
    }
    pub fn send_payer(&mut self, ixs: &[Instruction]) -> Result<(), TransactionError> {
        let fee = self.payer.pubkey();
        Self::send_raw(&mut self.svm, ixs, &fee, &[&self.payer])
    }
    pub fn send_support(&mut self, ixs: &[Instruction]) -> Result<(), TransactionError> {
        let fee = self.support.pubkey();
        Self::send_raw(&mut self.svm, ixs, &fee, &[&self.support])
    }
    pub fn send_outsider(&mut self, ixs: &[Instruction]) -> Result<(), TransactionError> {
        let fee = self.outsider.pubkey();
        Self::send_raw(&mut self.svm, ixs, &fee, &[&self.outsider])
    }
    pub fn set_time(&mut self, timestamp: i64) {
        let mut c = Clock::default();
        c.slot = 100;
        c.unix_timestamp = timestamp;
        self.svm.set_sysvar::<Clock>(&c);
    }
    pub fn balance(&self, key: &Pubkey) -> u64 {
        TokenState::unpack(&self.svm.get_account(key).unwrap().data)
            .unwrap()
            .amount
    }
    pub fn shop_state(&self) -> Shop {
        let a = self.svm.get_account(&self.shop).unwrap();
        Shop::try_deserialize(&mut a.data.as_slice()).unwrap()
    }
    pub fn permission_state(&self) -> SupportPermission {
        let a = self.svm.get_account(&self.permission).unwrap();
        SupportPermission::try_deserialize(&mut a.data.as_slice()).unwrap()
    }
    pub fn order(&self, id: u64) -> (Pubkey, Order) {
        let key = pda(&[b"order", self.shop.as_ref(), &id.to_le_bytes()]);
        let a = self.svm.get_account(&key).unwrap();
        (key, Order::try_deserialize(&mut a.data.as_slice()).unwrap())
    }
    pub fn vault(&self, order: &Pubkey) -> Pubkey {
        pda(&[b"vault", order.as_ref()])
    }
    pub fn add_support_ix(&self, authority: Pubkey, quota: u64) -> Instruction {
        Instruction {
            program_id: PROGRAM_ID,
            accounts: refund_desk::accounts::AddSupport {
                owner: self.owner.pubkey(),
                shop: self.shop,
                permission: pda(&[b"support", self.shop.as_ref(), authority.as_ref()]),
                system_program: SYSTEM_PROGRAM_ID,
            }
            .to_account_metas(None),
            data: refund_desk::instruction::AddSupport {
                authority,
                quota_per_period: quota,
            }
            .data(),
        }
    }
    pub fn pay_ix(&self, id: u64, amount: u64, source: Pubkey) -> Instruction {
        let current = self.shop_state().next_order_id;
        let order = pda(&[b"order", self.shop.as_ref(), &current.to_le_bytes()]);
        Instruction {
            program_id: PROGRAM_ID,
            accounts: refund_desk::accounts::PayOrder {
                payer: self.payer.pubkey(),
                shop: self.shop,
                order,
                vault: self.vault(&order),
                payer_token: source,
                mint: self.mint.pubkey(),
                token_program: CLASSIC_TOKEN,
                system_program: SYSTEM_PROGRAM_ID,
            }
            .to_account_metas(None),
            data: refund_desk::instruction::PayOrder {
                expected_order_id: id,
                amount,
            }
            .data(),
        }
    }
    pub fn set_support_ix(
        &self,
        owner: &Keypair,
        active: bool,
        quota: u64,
        revision: u64,
    ) -> Instruction {
        Instruction {
            program_id: PROGRAM_ID,
            accounts: refund_desk::accounts::SetSupport {
                owner: owner.pubkey(),
                shop: self.shop,
                permission: self.permission,
            }
            .to_account_metas(None),
            data: refund_desk::instruction::SetSupport {
                active,
                quota_per_period: quota,
                expected_revision: revision,
            }
            .data(),
        }
    }
    pub fn refund_ix(
        &self,
        order_id: u64,
        destination: Pubkey,
        amount: u64,
        expected_refunded: u64,
        revision: u64,
    ) -> Instruction {
        let order = pda(&[b"order", self.shop.as_ref(), &order_id.to_le_bytes()]);
        Instruction {
            program_id: PROGRAM_ID,
            accounts: refund_desk::accounts::Refund {
                support: self.support.pubkey(),
                shop: self.shop,
                permission: self.permission,
                order,
                vault: self.vault(&order),
                payer_token: destination,
                mint: self.mint.pubkey(),
                token_program: CLASSIC_TOKEN,
            }
            .to_account_metas(None),
            data: refund_desk::instruction::Refund {
                amount,
                expected_refunded,
                expected_permission_revision: revision,
            }
            .data(),
        }
    }
    pub fn refund_ix_with_program(
        &self,
        order_id: u64,
        destination: Pubkey,
        amount: u64,
        expected_refunded: u64,
        revision: u64,
        program: Pubkey,
    ) -> Instruction {
        let order = pda(&[b"order", self.shop.as_ref(), &order_id.to_le_bytes()]);
        Instruction {
            program_id: PROGRAM_ID,
            accounts: refund_desk::accounts::Refund {
                support: self.support.pubkey(),
                shop: self.shop,
                permission: self.permission,
                order,
                vault: self.vault(&order),
                payer_token: destination,
                mint: self.mint.pubkey(),
                token_program: program,
            }
            .to_account_metas(None),
            data: refund_desk::instruction::Refund {
                amount,
                expected_refunded,
                expected_permission_revision: revision,
            }
            .data(),
        }
    }
    pub fn settle_ix(&self, order_id: u64, merchant_token: Pubkey) -> Instruction {
        let order = pda(&[b"order", self.shop.as_ref(), &order_id.to_le_bytes()]);
        Instruction {
            program_id: PROGRAM_ID,
            accounts: refund_desk::accounts::Settle {
                shop: self.shop,
                order,
                vault: self.vault(&order),
                merchant_token,
                mint: self.mint.pubkey(),
                token_program: CLASSIC_TOKEN,
            }
            .to_account_metas(None),
            data: refund_desk::instruction::Settle {}.data(),
        }
    }
    pub fn close_order_ix(
        &self,
        order_id: u64,
        rent_recipient: Pubkey,
        merchant_token: Pubkey,
    ) -> Instruction {
        let order = pda(&[b"order", self.shop.as_ref(), &order_id.to_le_bytes()]);
        Instruction {
            program_id: PROGRAM_ID,
            accounts: refund_desk::accounts::CloseOrder {
                shop: self.shop,
                order,
                vault: self.vault(&order),
                rent_recipient,
                merchant_token,
                mint: self.mint.pubkey(),
                token_program: CLASSIC_TOKEN,
            }
            .to_account_metas(None),
            data: refund_desk::instruction::CloseOrder {}.data(),
        }
    }
    pub fn send_with_cu(
        svm: &mut LiteSVM,
        ixs: &[Instruction],
        signers: &[&Keypair],
        fee: &Pubkey,
    ) -> u64 {
        let tx =
            Transaction::new_signed_with_payer(ixs, Some(fee), signers, svm.latest_blockhash());
        svm.send_transaction(tx).unwrap().compute_units_consumed
    }
    pub fn create_secondary_mint(&mut self) -> Keypair {
        let mint = Keypair::new();
        let rent = self.svm.minimum_balance_for_rent_exemption(Mint::LEN);
        let ixs = [
            system_instruction::create_account(
                &self.owner.pubkey(),
                &mint.pubkey(),
                rent,
                Mint::LEN as u64,
                &CLASSIC_TOKEN,
            ),
            token_ix::initialize_mint(
                &CLASSIC_TOKEN,
                &mint.pubkey(),
                &self.owner.pubkey(),
                None,
                6,
            )
            .unwrap(),
        ];
        Self::send_raw(
            &mut self.svm,
            &ixs,
            &self.owner.pubkey(),
            &[&self.owner, &mint],
        )
        .unwrap();
        mint
    }
    pub fn pay_ix_with_mint(
        &self,
        id: u64,
        amount: u64,
        source: Pubkey,
        mint: Pubkey,
    ) -> Instruction {
        let current = self.shop_state().next_order_id;
        let order = pda(&[b"order", self.shop.as_ref(), &current.to_le_bytes()]);
        Instruction {
            program_id: PROGRAM_ID,
            accounts: refund_desk::accounts::PayOrder {
                payer: self.payer.pubkey(),
                shop: self.shop,
                order,
                vault: self.vault(&order),
                payer_token: source,
                mint,
                token_program: CLASSIC_TOKEN,
                system_program: SYSTEM_PROGRAM_ID,
            }
            .to_account_metas(None),
            data: refund_desk::instruction::PayOrder {
                expected_order_id: id,
                amount,
            }
            .data(),
        }
    }
    pub fn assert_failure_unchanged(
        svm: &mut LiteSVM,
        ix: Instruction,
        signers: &[&Keypair],
        fee: &Pubkey,
        expected: RefundDeskError,
        watched: &[Pubkey],
    ) {
        let before: Vec<_> = watched
            .iter()
            .map(|k| {
                TokenState::unpack(&svm.get_account(k).unwrap().data)
                    .unwrap()
                    .amount
            })
            .collect();
        let expected_code = anchor_lang::error::ERROR_CODE_OFFSET + expected as u32;
        let tx =
            Transaction::new_signed_with_payer(&[ix], Some(fee), signers, svm.latest_blockhash());
        let failure = svm
            .send_transaction(tx)
            .expect_err("instruction should fail");
        let err = failure.err;
        let code = match &err {
            TransactionError::InstructionError(_, InstructionError::Custom(c)) => *c,
            _ => panic!("expected custom error {expected_code}, got {err:?}"),
        };
        assert_eq!(
            code, expected_code,
            "wrong custom error: expected {expected:?}; transaction error {err:?}; logs {:?}",
            failure.meta.logs
        );
        let after: Vec<_> = watched
            .iter()
            .map(|k| {
                TokenState::unpack(&svm.get_account(k).unwrap().data)
                    .unwrap()
                    .amount
            })
            .collect();
        assert_eq!(before, after, "failed instruction changed token balances");
    }
}
