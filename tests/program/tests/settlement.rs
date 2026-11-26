use refund_desk::errors::RefundDeskError;
use solana_sdk::{instruction::Instruction, program_pack::Pack, signature::Signer};
use spl_token_interface::state::Account as TokenState;
use tests_program::{Env, CLASSIC_TOKEN};

fn donate_ix(
    e: &Env,
    source: solana_sdk::pubkey::Pubkey,
    vault: solana_sdk::pubkey::Pubkey,
    authority: solana_sdk::pubkey::Pubkey,
    amount: u64,
) -> Instruction {
    spl_token_interface::instruction::transfer_checked(
        &CLASSIC_TOKEN,
        &source,
        &e.mint.pubkey(),
        &vault,
        &authority,
        &[],
        amount,
        6,
    )
    .unwrap()
}

fn account_amount(e: &Env, key: &solana_sdk::pubkey::Pubkey) -> u64 {
    TokenState::unpack(&e.svm.get_account(key).unwrap().data)
        .unwrap()
        .amount
}

#[test]
fn settle_deadline_permissions_destination_and_replay() {
    let mut e = Env::new();
    e.send_payer(&[e.pay_ix(0, 100, e.payer_token.pubkey())])
        .unwrap();
    let (order_key, order) = e.order(0);
    let vault = e.vault(&order_key);
    let merchant_before = e.balance(&e.owner_token.pubkey());
    for (time, outsider) in [
        (order.refund_deadline - 1, false),
        (order.refund_deadline - 1, true),
    ] {
        e.set_time(time);
        let ix = e.settle_ix(0, e.owner_token.pubkey());
        let (fee, signers) = if outsider {
            (e.outsider.pubkey(), vec![&e.outsider])
        } else {
            (e.owner.pubkey(), vec![&e.owner])
        };
        let expected = [e.owner_token.pubkey(), vault];
        let before = expected.map(|key| account_amount(&e, &key));
        Env::assert_failure_unchanged(
            &mut e.svm,
            ix,
            &signers,
            &fee,
            RefundDeskError::RefundWindowOpen,
            &expected,
        );
        assert_eq!(expected.map(|key| account_amount(&e, &key)), before);
    }
    e.set_time(order.refund_deadline);
    e.svm.expire_blockhash();
    e.send_outsider(&[e.settle_ix(0, e.owner_token.pubkey())])
        .unwrap();
    let settled = e.order(0).1;
    assert!(settled.settled);
    assert_eq!(settled.settled_amount, 100);
    assert_eq!(e.balance(&e.owner_token.pubkey()), merchant_before + 100);
    let ix = e.settle_ix(0, e.owner_token.pubkey());
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.owner],
        &e.owner.pubkey(),
        RefundDeskError::AlreadySettled,
        &[e.owner_token.pubkey(), vault],
    );
}

#[test]
fn settle_checks_merchant_and_refund_after_settle_is_rejected_first_as_already_settled() {
    let mut e = Env::new();
    e.send_owner(&[e.add_support_ix(e.support.pubkey(), 100)])
        .unwrap();
    e.send_payer(&[e.pay_ix(0, 50, e.payer_token.pubkey())])
        .unwrap();
    let (order_key, order) = e.order(0);
    let vault = e.vault(&order_key);
    e.set_time(order.refund_deadline);
    let ix = e.settle_ix(0, e.support_token.pubkey());
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.outsider],
        &e.outsider.pubkey(),
        RefundDeskError::WrongMerchantDestination,
        &[vault, e.support_token.pubkey()],
    );
    e.send_outsider(&[e.settle_ix(0, e.owner_token.pubkey())])
        .unwrap();
    let ix = e.refund_ix(0, e.payer_token.pubkey(), 1, 0, 1);
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.support],
        &e.support.pubkey(),
        RefundDeskError::AlreadySettled,
        &[vault, e.payer_token.pubkey()],
    );
}

#[test]
fn close_requires_settlement_and_payer_rent_recipient_then_returns_both_rents() {
    let mut e = Env::new();
    e.send_payer(&[e.pay_ix(0, 40, e.payer_token.pubkey())])
        .unwrap();
    let (order, _) = e.order(0);
    let vault = e.vault(&order);
    let deadline = e.order(0).1.refund_deadline;
    e.set_time(deadline);
    let close = e.close_order_ix(0, e.payer.pubkey(), e.owner_token.pubkey());
    Env::assert_failure_unchanged(
        &mut e.svm,
        close,
        &[&e.outsider],
        &e.outsider.pubkey(),
        RefundDeskError::OrderNotSettled,
        &[vault, e.owner_token.pubkey()],
    );
    e.send_outsider(&[e.settle_ix(0, e.owner_token.pubkey())])
        .unwrap();
    let close_wrong = e.close_order_ix(0, e.outsider.pubkey(), e.owner_token.pubkey());
    Env::assert_failure_unchanged(
        &mut e.svm,
        close_wrong,
        &[&e.outsider],
        &e.outsider.pubkey(),
        RefundDeskError::WrongAuthority,
        &[vault, e.owner_token.pubkey()],
    );
    e.svm.expire_blockhash();
    let order_rent = e.svm.get_account(&order).unwrap().lamports;
    let vault_rent = e.svm.get_account(&vault).unwrap().lamports;
    let payer_before = e.svm.get_account(&e.payer.pubkey()).unwrap().lamports;
    e.send_outsider(&[e.close_order_ix(0, e.payer.pubkey(), e.owner_token.pubkey())])
        .unwrap();
    assert!(e.svm.get_account(&order).is_none());
    assert!(e.svm.get_account(&vault).is_none());
    assert_eq!(
        e.svm.get_account(&e.payer.pubkey()).unwrap().lamports - payer_before,
        order_rent + vault_rent
    );
    let old_id = e.pay_ix(0, 10, e.payer_token.pubkey());
    Env::assert_failure_unchanged(
        &mut e.svm,
        old_id,
        &[&e.payer],
        &e.payer.pubkey(),
        RefundDeskError::StaleOrderId,
        &[e.payer_token.pubkey()],
    );
}

#[test]
fn donations_before_and_after_settlement_are_swept_without_changing_refund_allowance_and_conserve_funds(
) {
    let mut e = Env::new();
    e.send_owner(&[e.add_support_ix(e.support.pubkey(), 1_000)])
        .unwrap();
    let p = 100u64;
    let d_before = 5u64;
    let d_after = 3u64;
    let r = 20u64;
    let payer_start = e.balance(&e.payer_token.pubkey()) as u128;
    let merchant_start = e.balance(&e.owner_token.pubkey()) as u128;
    let mut cu = Vec::new();
    let ix = e.pay_ix(0, p, e.payer_token.pubkey());
    let fee = e.payer.pubkey();
    cu.push((
        "pay_order",
        Env::send_with_cu(&mut e.svm, &[ix], &[&e.payer], &fee),
    ));
    let (order, _) = e.order(0);
    let vault = e.vault(&order);
    assert_eq!(p as u128, e.balance(&vault) as u128);
    let ix = donate_ix(
        &e,
        e.payer_token.pubkey(),
        vault,
        e.payer.pubkey(),
        d_before,
    );
    let fee = e.payer.pubkey();
    cu.push((
        "donation_before_settle",
        Env::send_with_cu(&mut e.svm, &[ix], &[&e.payer], &fee),
    ));
    assert_eq!(p as u128 + d_before as u128, e.balance(&vault) as u128);
    let ix = e.refund_ix(0, e.payer_token.pubkey(), r, 0, 1);
    let fee = e.support.pubkey();
    cu.push((
        "refund",
        Env::send_with_cu(&mut e.svm, &[ix], &[&e.support], &fee),
    ));
    assert_eq!(
        p as u128 + d_before as u128,
        r as u128 + e.balance(&vault) as u128
    );
    let deadline = e.order(0).1.refund_deadline;
    e.set_time(deadline);
    let ix = e.settle_ix(0, e.owner_token.pubkey());
    let fee = e.outsider.pubkey();
    cu.push((
        "settle",
        Env::send_with_cu(&mut e.svm, &[ix], &[&e.outsider], &fee),
    ));
    let state = e.order(0).1;
    assert_eq!(state.amount_paid, p);
    assert_eq!(state.amount_refunded, r);
    assert_eq!(state.settled_amount, p - r);
    assert!(state.settled);
    assert_eq!(
        p as u128 + d_before as u128,
        r as u128 + state.settled_amount as u128 + d_before as u128 + e.balance(&vault) as u128
    );
    assert_eq!(
        e.balance(&e.owner_token.pubkey()) as u128 - merchant_start,
        (p - r + d_before) as u128
    );
    let ix = donate_ix(&e, e.payer_token.pubkey(), vault, e.payer.pubkey(), d_after);
    let fee = e.payer.pubkey();
    cu.push((
        "donation_after_settle",
        Env::send_with_cu(&mut e.svm, &[ix], &[&e.payer], &fee),
    ));
    let v = e.balance(&vault) as u128;
    assert_eq!(
        p as u128 + (d_before + d_after) as u128,
        r as u128 + (p - r) as u128 + d_before as u128 + v
    );
    let payer_balance = e.balance(&e.payer_token.pubkey()) as u128;
    assert_eq!(
        e.balance(&e.payer_token.pubkey()),
        (payer_start as u64) - p + r - d_before - d_after
    );
    let payer_lamports = e.svm.get_account(&e.payer.pubkey()).unwrap().lamports;
    let vault_lamports = e.svm.get_account(&vault).unwrap().lamports;
    let order_lamports = e.svm.get_account(&order).unwrap().lamports;
    let ix = e.close_order_ix(0, e.payer.pubkey(), e.owner_token.pubkey());
    let fee = e.outsider.pubkey();
    cu.push((
        "close_order",
        Env::send_with_cu(&mut e.svm, &[ix], &[&e.outsider], &fee),
    ));
    let x = (d_before + d_after) as u128;
    let s = (p - r) as u128;
    let v_after_close = 0u128;
    assert_eq!(
        p as u128 + (d_before + d_after) as u128,
        r as u128 + s + x + v_after_close
    );
    assert_eq!(v, d_after as u128);
    assert_eq!(
        e.balance(&e.owner_token.pubkey()) as u128 - merchant_start,
        s + x
    );
    assert_eq!(payer_balance, e.balance(&e.payer_token.pubkey()) as u128);
    assert_eq!(
        e.svm.get_account(&e.payer.pubkey()).unwrap().lamports,
        payer_lamports + vault_lamports + order_lamports
    );
    assert!(e.svm.get_account(&order).is_none());
    assert!(e.svm.get_account(&vault).is_none());
    let report = cu
        .iter()
        .map(|(name, units)| format!("| `{name}` | {units} |"))
        .collect::<Vec<_>>()
        .join("\n");
    std::fs::write(
        "../../docs/COMPUTE_UNITS.md",
        format!("# LiteSVM compute units\n\nMeasured from transaction metadata for the full settlement lifecycle scenario. Values include the SPL Token donation transfers.\n\n| Instruction | CU consumed |\n|---|---:|\n{report}\n"),
    )
    .expect("write compute unit report");
}
