use anchor_lang::{InstructionData, ToAccountMetas};
use refund_desk::errors::RefundDeskError;
use refund_desk::ID;
use solana_sdk::instruction::Instruction;
use solana_sdk::signature::Signer;
use tests_program::Env;

#[test]
fn permission_owner_revision_reenable_and_utc_period_rules() {
    let mut e = Env::new();
    let ix = e.add_support_ix(e.support.pubkey(), 50);
    e.send_owner(&[ix]).unwrap();
    let outsider_add = Instruction {
        program_id: ID,
        accounts: refund_desk::accounts::AddSupport {
            owner: e.outsider.pubkey(),
            shop: e.shop,
            permission: tests_program::pda(&[
                b"support",
                e.shop.as_ref(),
                e.outsider.pubkey().as_ref(),
            ]),
            system_program: tests_program::SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: refund_desk::instruction::AddSupport {
            authority: e.outsider.pubkey(),
            quota_per_period: 10,
        }
        .data(),
    };
    let fee = e.outsider.pubkey();
    Env::assert_failure_unchanged(
        &mut e.svm,
        outsider_add,
        &[&e.outsider],
        &fee,
        RefundDeskError::WrongAuthority,
        &[e.payer_token.pubkey()],
    );
    let nonowner = e.set_support_ix(&e.outsider, false, 50, 1);
    Env::assert_failure_unchanged(
        &mut e.svm,
        nonowner,
        &[&e.outsider],
        &fee,
        RefundDeskError::WrongAuthority,
        &[e.payer_token.pubkey()],
    );
    let ix = e.pay_ix(0, 20, e.payer_token.pubkey());
    e.send_payer(&[ix]).unwrap();
    let ix = e.refund_ix(0, e.payer_token.pubkey(), 10, 0, 1);
    e.send_support(&[ix]).unwrap();
    let stale = e.set_support_ix(&e.owner, false, 50, 0);
    let fee = e.owner.pubkey();
    Env::assert_failure_unchanged(
        &mut e.svm,
        stale,
        &[&e.owner],
        &fee,
        RefundDeskError::StalePermission,
        &[e.payer_token.pubkey()],
    );
    let ix = e.set_support_ix(&e.owner, false, 50, 1);
    e.send_owner(&[ix]).unwrap();
    let ix = e.set_support_ix(&e.owner, true, 50, 2);
    e.send_owner(&[ix]).unwrap();
    assert_eq!(e.permission_state().spent_in_period, 10);
    assert_eq!(e.permission_state().revision, 3);
    e.set_time(1_800_086_400);
    let ix = e.set_support_ix(&e.owner, true, 50, 3);
    e.send_owner(&[ix]).unwrap();
    assert_eq!(e.permission_state().spent_in_period, 0);
    assert_eq!(
        e.permission_state().period_index,
        (1_800_086_400 / 86_400) as u64
    );
    e.set_time(1_800_086_401);
    let ix = e.pay_ix(1, 20, e.payer_token.pubkey());
    e.send_payer(&[ix]).unwrap();
    let ix = e.refund_ix(1, e.payer_token.pubkey(), 10, 0, 4);
    e.send_support(&[ix]).unwrap();
    let ix = e.set_support_ix(&e.owner, true, 5, 4);
    e.send_owner(&[ix]).unwrap();
    assert_eq!(e.permission_state().spent_in_period, 10);
    assert_eq!(e.permission_state().quota_per_period, 5);
}
