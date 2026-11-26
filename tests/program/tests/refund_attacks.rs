use anchor_lang::{InstructionData, ToAccountMetas};
use refund_desk::errors::RefundDeskError;
use refund_desk::ID;
use solana_sdk::signature::Signer;
use tests_program::Env;

#[test]
fn compare_and_set_replay_and_order_limit_are_rejected_atomically() {
    let mut e = Env::new();
    let ix = e.add_support_ix(e.support.pubkey(), 500);
    e.send_owner(&[ix]).unwrap();
    let ix = e.pay_ix(0, 100, e.payer_token.pubkey());
    e.send_payer(&[ix]).unwrap();
    let vault = e.vault(&e.order(0).0);
    let ix = e.refund_ix(0, e.payer_token.pubkey(), 10, 0, 1);
    e.send_support(&[ix]).unwrap();
    e.svm.expire_blockhash();
    let ix = e.refund_ix(0, e.payer_token.pubkey(), 10, 0, 1);
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.support],
        &e.support.pubkey(),
        RefundDeskError::StaleRefundState,
        &[e.payer_token.pubkey(), vault],
    );
    let ix = e.refund_ix(0, e.payer_token.pubkey(), 100, 10, 1);
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.support],
        &e.support.pubkey(),
        RefundDeskError::OrderLimitExceeded,
        &[e.payer_token.pubkey(), vault],
    );
    assert_eq!(e.order(0).1.amount_refunded, 10);
    assert_eq!(e.permission_state().spent_in_period, 10);
}

#[test]
fn separate_orders_share_one_daily_quota_and_wrong_destination_fails() {
    let mut e = Env::new();
    let ix = e.add_support_ix(e.support.pubkey(), 30);
    e.send_owner(&[ix]).unwrap();
    let ix = e.pay_ix(0, 20, e.payer_token.pubkey());
    e.send_payer(&[ix]).unwrap();
    let ix = e.pay_ix(1, 20, e.payer_token.pubkey());
    e.send_payer(&[ix]).unwrap();
    let ix = e.refund_ix(0, e.support_token.pubkey(), 1, 0, 1);
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.support],
        &e.support.pubkey(),
        RefundDeskError::WrongRefundDestination,
        &[e.payer_token.pubkey(), e.support_token.pubkey()],
    );
    let ix = e.refund_ix(0, e.payer_token.pubkey(), 20, 0, 1);
    e.send_support(&[ix]).unwrap();
    let v1 = e.vault(&e.order(1).0);
    let ix = e.refund_ix(1, e.payer_token.pubkey(), 20, 0, 1);
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.support],
        &e.support.pubkey(),
        RefundDeskError::QuotaExceeded,
        &[e.payer_token.pubkey(), v1],
    );
    assert_eq!(e.permission_state().spent_in_period, 20);
    assert_eq!(e.order(1).1.amount_refunded, 0);
}

#[test]
fn refund_is_allowed_before_deadline_and_rejected_at_deadline() {
    let mut e = Env::new();
    let ix = e.add_support_ix(e.support.pubkey(), 100);
    e.send_owner(&[ix]).unwrap();
    let ix = e.pay_ix(0, 50, e.payer_token.pubkey());
    e.send_payer(&[ix]).unwrap();
    let o = e.order(0).1;
    let vault = e.vault(&e.order(0).0);
    e.set_time(o.refund_deadline - 1);
    let ix = e.refund_ix(0, e.payer_token.pubkey(), 1, 0, 1);
    e.send_support(&[ix]).unwrap();
    e.set_time(o.refund_deadline);
    let ix = e.refund_ix(0, e.payer_token.pubkey(), 1, 1, 1);
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.support],
        &e.support.pubkey(),
        RefundDeskError::RefundWindowClosed,
        &[e.payer_token.pubkey(), vault],
    );
    assert_eq!(e.order(0).1.amount_refunded, 1);
}

#[test]
fn token_2022_program_is_rejected_as_non_classic() {
    let mut e = Env::new();
    let ix = e.add_support_ix(e.support.pubkey(), 100);
    e.send_owner(&[ix]).unwrap();
    let ix = e.pay_ix(0, 20, e.payer_token.pubkey());
    e.send_payer(&[ix]).unwrap();
    let token_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
        .parse()
        .unwrap();
    let ix = e.refund_ix_with_program(0, e.payer_token.pubkey(), 1, 0, 1, token_2022);
    let vault = e.vault(&e.order(0).0);
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.support],
        &e.support.pubkey(),
        RefundDeskError::UnsupportedTokenProgram,
        &[e.payer_token.pubkey(), vault],
    );
}

#[test]
fn refund_with_stale_permission_revision_is_rejected_atomically() {
    let mut e = Env::new();
    let ix = e.add_support_ix(e.support.pubkey(), 50);
    e.send_owner(&[ix]).unwrap();
    let ix = e.pay_ix(0, 20, e.payer_token.pubkey());
    e.send_payer(&[ix]).unwrap();
    let vault = e.vault(&e.order(0).0);
    let ix = e.refund_ix(0, e.payer_token.pubkey(), 1, 0, 0);
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.support],
        &e.support.pubkey(),
        RefundDeskError::StalePermission,
        &[e.payer_token.pubkey(), vault],
    );
    assert_eq!(e.order(0).1.amount_refunded, 0);
    assert_eq!(e.permission_state().spent_in_period, 0);
}

#[test]
fn permission_and_order_from_another_shop_are_rejected() {
    let mut e = Env::new();
    let owner2 = e.outsider.pubkey();
    let shop2 = tests_program::pda(&[b"shop", owner2.as_ref(), e.mint.pubkey().as_ref()]);
    let create = solana_sdk::instruction::Instruction {
        program_id: ID,
        accounts: refund_desk::accounts::CreateShop {
            owner: owner2,
            shop: shop2,
            mint: e.mint.pubkey(),
            token_program: tests_program::CLASSIC_TOKEN,
            system_program: tests_program::SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: refund_desk::instruction::CreateShop {
            refund_window_secs: 300,
        }
        .data(),
    };
    let fee = owner2;
    Env::send_raw(&mut e.svm, &[create], &fee, &[&e.outsider]).unwrap();
    let permission2 =
        tests_program::pda(&[b"support", shop2.as_ref(), e.support.pubkey().as_ref()]);
    let add = solana_sdk::instruction::Instruction {
        program_id: ID,
        accounts: refund_desk::accounts::AddSupport {
            owner: owner2,
            shop: shop2,
            permission: permission2,
            system_program: tests_program::SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: refund_desk::instruction::AddSupport {
            authority: e.support.pubkey(),
            quota_per_period: 100,
        }
        .data(),
    };
    Env::send_raw(&mut e.svm, &[add], &fee, &[&e.outsider]).unwrap();
    let order2 = tests_program::pda(&[b"order", shop2.as_ref(), &0u64.to_le_bytes()]);
    let vault2 = tests_program::pda(&[b"vault", order2.as_ref()]);
    let pay = solana_sdk::instruction::Instruction {
        program_id: ID,
        accounts: refund_desk::accounts::PayOrder {
            payer: e.payer.pubkey(),
            shop: shop2,
            order: order2,
            vault: vault2,
            payer_token: e.payer_token.pubkey(),
            mint: e.mint.pubkey(),
            token_program: tests_program::CLASSIC_TOKEN,
            system_program: tests_program::SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: refund_desk::instruction::PayOrder {
            expected_order_id: 0,
            amount: 10,
        }
        .data(),
    };
    let fee_payer = e.payer.pubkey();
    Env::send_raw(&mut e.svm, &[pay], &fee_payer, &[&e.payer]).unwrap();
    let refund = solana_sdk::instruction::Instruction {
        program_id: ID,
        accounts: refund_desk::accounts::Refund {
            support: e.support.pubkey(),
            shop: e.shop,
            permission: permission2,
            order: order2,
            vault: vault2,
            payer_token: e.payer_token.pubkey(),
            mint: e.mint.pubkey(),
            token_program: tests_program::CLASSIC_TOKEN,
        }
        .to_account_metas(None),
        data: refund_desk::instruction::Refund {
            amount: 1,
            expected_refunded: 0,
            expected_permission_revision: 1,
        }
        .data(),
    };
    Env::assert_failure_unchanged(
        &mut e.svm,
        refund,
        &[&e.support],
        &e.support.pubkey(),
        RefundDeskError::WrongShop,
        &[e.payer_token.pubkey(), vault2],
    );
}
