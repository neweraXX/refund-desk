use refund_desk::errors::RefundDeskError;
use solana_sdk::signature::Signer;
use tests_program::Env;

#[test]
fn payment_rejects_invalid_amount_id_authority_and_mint_then_increments_id() {
    let mut e = Env::new();
    let initial = e.balance(&e.payer_token.pubkey());
    let ix = e.pay_ix(0, 0, e.payer_token.pubkey());
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.payer],
        &e.payer.pubkey(),
        RefundDeskError::InvalidAmount,
        &[e.payer_token.pubkey()],
    );
    assert_eq!(e.shop_state().next_order_id, 0);
    assert_eq!(e.balance(&e.payer_token.pubkey()), initial);
    let ix = e.pay_ix(99, 10, e.payer_token.pubkey());
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.payer],
        &e.payer.pubkey(),
        RefundDeskError::StaleOrderId,
        &[e.payer_token.pubkey()],
    );
    let ix = e.pay_ix(0, 10, e.support_token.pubkey());
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.payer],
        &e.payer.pubkey(),
        RefundDeskError::WrongPayerTokenAccount,
        &[e.payer_token.pubkey(), e.support_token.pubkey()],
    );
    let fake_mint = e.create_secondary_mint();
    let ix = e.pay_ix_with_mint(0, 10, e.payer_token.pubkey(), fake_mint.pubkey());
    Env::assert_failure_unchanged(
        &mut e.svm,
        ix,
        &[&e.payer],
        &e.payer.pubkey(),
        RefundDeskError::WrongMint,
        &[e.payer_token.pubkey()],
    );
    let ix = e.pay_ix(0, 100, e.payer_token.pubkey());
    e.send_payer(&[ix]).unwrap();
    let (_, o) = e.order(0);
    assert_eq!(o.order_id, 0);
    assert_eq!(o.amount_paid, 100);
    assert_eq!(o.refund_deadline, o.paid_at + 300);
    assert_eq!(e.shop_state().next_order_id, 1);
    assert_eq!(e.balance(&e.payer_token.pubkey()), initial - 100);
}
