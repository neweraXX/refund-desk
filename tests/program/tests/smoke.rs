use anchor_lang::{InstructionData, ToAccountMetas};
use base64::Engine;
use litesvm::LiteSVM;
use refund_desk::ID as REFUND_DESK_ID;
use solana_sdk::{
    clock::Clock,
    instruction::Instruction,
    program_pack::Pack,
    signature::{Keypair, Signer},
    transaction::Transaction,
};

fn program_bytes() -> Vec<u8> {
    std::fs::read("../../target/deploy/refund_desk.so")
        .expect("build refund_desk.so before running this test")
}

fn ping_instruction() -> Instruction {
    Instruction {
        program_id: REFUND_DESK_ID,
        accounts: refund_desk::accounts::Ping {}.to_account_metas(None),
        data: refund_desk::instruction::Ping {}.data(),
    }
}

#[test]
fn ping_executes_compiled_program_with_signature() {
    let payer = Keypair::new();
    let mut svm = LiteSVM::new();
    svm.add_program(REFUND_DESK_ID, &program_bytes()).unwrap();
    svm.airdrop(&payer.pubkey(), 1_000_000_000).unwrap();

    let tx = Transaction::new_signed_with_payer(
        &[ping_instruction()], Some(&payer.pubkey()), &[&payer], svm.latest_blockhash(),
    );
    let result = svm.send_transaction(tx);
    assert!(result.is_ok(), "ping transaction failed: {result:?}");
}

#[test]
fn ping_observes_updated_clock_sysvar() {
    let payer = Keypair::new();
    let mut svm = LiteSVM::new();
    svm.add_program(REFUND_DESK_ID, &program_bytes()).unwrap();
    svm.airdrop(&payer.pubkey(), 1_000_000_000).unwrap();

    let mut clock = Clock::default();
    clock.slot = 77;
    clock.unix_timestamp = 1_800_000_123;
    svm.set_sysvar::<Clock>(&clock);
    let tx = Transaction::new_signed_with_payer(
        &[ping_instruction()], Some(&payer.pubkey()), &[&payer], svm.latest_blockhash(),
    );
    let result = svm.send_transaction(tx).unwrap();
    assert_eq!(svm.get_sysvar::<Clock>().unix_timestamp, 1_800_000_123);
    let event_data = result.logs.iter()
        .find_map(|line| line.strip_prefix("Program data: "))
        .map(|encoded| base64::engine::general_purpose::STANDARD.decode(encoded).unwrap())
        .expect("ping should emit Pong event data");
    assert_eq!(u64::from_le_bytes(event_data[8..16].try_into().unwrap()), 77);
    assert_eq!(i64::from_le_bytes(event_data[16..24].try_into().unwrap()), 1_800_000_123);
}

#[test]
fn bundled_token_program_processes_transfer_checked() {
    use solana_system_interface::instruction as system_instruction;
    use spl_token_interface::{instruction as token_ix, state::{Account as TokenAccount, Mint}};

    let payer = Keypair::new();
    let mint = Keypair::new();
    let source = Keypair::new();
    let destination = Keypair::new();
    let mut svm = LiteSVM::new();
    svm.airdrop(&payer.pubkey(), 2_000_000_000).unwrap();

    let token_program = spl_token::id();
    let mint_rent = svm.minimum_balance_for_rent_exemption(Mint::LEN);
    let token_rent = svm.minimum_balance_for_rent_exemption(TokenAccount::LEN);
    let setup = [
        system_instruction::create_account(&payer.pubkey(), &mint.pubkey(), mint_rent, Mint::LEN as u64, &token_program),
        token_ix::initialize_mint(&token_program, &mint.pubkey(), &payer.pubkey(), None, 6).unwrap(),
        system_instruction::create_account(&payer.pubkey(), &source.pubkey(), token_rent, TokenAccount::LEN as u64, &token_program),
        token_ix::initialize_account(&token_program, &source.pubkey(), &mint.pubkey(), &payer.pubkey()).unwrap(),
        system_instruction::create_account(&payer.pubkey(), &destination.pubkey(), token_rent, TokenAccount::LEN as u64, &token_program),
        token_ix::initialize_account(&token_program, &destination.pubkey(), &mint.pubkey(), &payer.pubkey()).unwrap(),
        token_ix::mint_to(&token_program, &mint.pubkey(), &source.pubkey(), &payer.pubkey(), &[], 100).unwrap(),
    ];
    let setup_tx = Transaction::new_signed_with_payer(
        &setup, Some(&payer.pubkey()), &[&payer, &mint, &source, &destination], svm.latest_blockhash(),
    );
    svm.send_transaction(setup_tx).unwrap();

    let transfer = token_ix::transfer_checked(
        &token_program, &source.pubkey(), &mint.pubkey(), &destination.pubkey(), &payer.pubkey(), &[], 10, 6,
    ).unwrap();
    let transfer_tx = Transaction::new_signed_with_payer(
        &[transfer], Some(&payer.pubkey()), &[&payer], svm.latest_blockhash(),
    );
    svm.send_transaction(transfer_tx).unwrap();

    let source_state = TokenAccount::unpack(&svm.get_account(&source.pubkey()).unwrap().data).unwrap();
    let destination_state = TokenAccount::unpack(&svm.get_account(&destination.pubkey()).unwrap().data).unwrap();
    assert_eq!(source_state.amount, 90);
    assert_eq!(destination_state.amount, 10);
}
