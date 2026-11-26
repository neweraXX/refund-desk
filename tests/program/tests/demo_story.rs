use refund_desk::errors::RefundDeskError;
use solana_sdk::signature::Signer;
use tests_program::Env;

#[test]
fn requested_demo_story_checks_state_and_balances() {
    let mut e = Env::new();
    let ix = e.add_support_ix(e.support.pubkey(), 30);
    e.send_owner(&[ix]).unwrap();
    assert_eq!(e.permission_state().quota_per_period, 30);
    let ix = e.pay_ix(0, 100, e.payer_token.pubkey());
    e.send_payer(&[ix]).unwrap();
    let (order, o) = e.order(0);
    let vault = e.vault(&order);
    assert_eq!(
        (
            o.amount_paid,
            o.amount_refunded,
            o.refund_deadline - o.paid_at
        ),
        (100, 0, 300)
    );
    assert_eq!(e.balance(&e.payer_token.pubkey()), 999_900);
    assert_eq!(e.balance(&vault), 100);
    let ix = e.refund_ix(0, e.support_token.pubkey(), 20, 0, 1);
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.support],
        &e.support.pubkey(),
        RefundDeskError::WrongRefundDestination,
        &[e.payer_token.pubkey(), e.support_token.pubkey(), vault],
    );
    assert_eq!(e.order(0).1.amount_refunded, 0);
    assert_eq!(e.permission_state().spent_in_period, 0);
    let ix = e.refund_ix(0, e.payer_token.pubkey(), 20, 0, 1);
    e.send_support(&[ix]).unwrap();
    assert_eq!(e.balance(&e.payer_token.pubkey()), 999_920);
    assert_eq!(e.balance(&vault), 80);
    assert_eq!(e.order(0).1.amount_refunded, 20);
    assert_eq!(e.permission_state().spent_in_period, 20);
    let ix = e.refund_ix(0, e.payer_token.pubkey(), 15, 20, 1);
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.support],
        &e.support.pubkey(),
        RefundDeskError::QuotaExceeded,
        &[e.payer_token.pubkey(), vault],
    );
    let ix = e.set_support_ix(&e.owner, false, 30, 1);
    e.send_owner(&[ix]).unwrap();
    let ix = e.refund_ix(0, e.payer_token.pubkey(), 1, 20, 2);
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.support],
        &e.support.pubkey(),
        RefundDeskError::PermissionRevoked,
        &[e.payer_token.pubkey(), vault],
    );
    assert_eq!(e.permission_state().spent_in_period, 20);
}
