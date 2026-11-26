use crate::{
    constants::*,
    errors::RefundDeskError,
    events,
    state::{Order, Shop, SupportPermission},
};
use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

#[derive(Accounts)]
pub struct Refund<'info> {
    pub support: Signer<'info>,
    #[account(constraint=shop.schema_version==1 @ RefundDeskError::UnsupportedAccountVersion)]
    pub shop: Account<'info, Shop>,
    #[account(mut,seeds=[SUPPORT_SEED,permission.shop.as_ref(),permission.authority.as_ref()],bump=permission.bump,has_one=shop @ RefundDeskError::WrongShop,constraint=permission.authority==support.key() @ RefundDeskError::WrongAuthority,constraint=permission.schema_version==1 @ RefundDeskError::UnsupportedAccountVersion)]
    pub permission: Account<'info, SupportPermission>,
    #[account(mut,seeds=[ORDER_SEED,order.shop.as_ref(),&order.order_id.to_le_bytes()],bump=order.bump,has_one=shop @ RefundDeskError::WrongShop,constraint=order.schema_version==1 @ RefundDeskError::UnsupportedAccountVersion)]
    pub order: Account<'info, Order>,
    #[account(mut,seeds=[VAULT_SEED,order.key().as_ref()],bump=order.vault_bump,token::mint=mint,token::authority=order)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut)]
    pub payer_token: InterfaceAccount<'info, TokenAccount>,
    pub mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
}

pub fn handler(
    ctx: Context<Refund>,
    amount: u64,
    expected_refunded: u64,
    expected_permission_revision: u64,
) -> Result<()> {
    require_keys_eq!(
        ctx.accounts.token_program.key(),
        anchor_spl::token::ID,
        RefundDeskError::UnsupportedTokenProgram
    );
    require_keys_eq!(
        ctx.accounts.shop.token_program,
        anchor_spl::token::ID,
        RefundDeskError::UnsupportedTokenProgram
    );
    require_keys_eq!(
        ctx.accounts.mint.key(),
        ctx.accounts.shop.mint,
        RefundDeskError::WrongMint
    );
    let now = Clock::get()?.unix_timestamp;
    require_keys_eq!(
        ctx.accounts.permission.shop,
        ctx.accounts.shop.key(),
        RefundDeskError::WrongShop
    );
    require_keys_eq!(
        ctx.accounts.order.shop,
        ctx.accounts.shop.key(),
        RefundDeskError::WrongShop
    );
    require_keys_eq!(
        ctx.accounts.permission.authority,
        ctx.accounts.support.key(),
        RefundDeskError::WrongAuthority
    );
    let (permission_key, permission_bump) = Pubkey::find_program_address(
        &[
            SUPPORT_SEED,
            ctx.accounts.shop.key().as_ref(),
            ctx.accounts.support.key().as_ref(),
        ],
        ctx.program_id,
    );
    require_keys_eq!(
        ctx.accounts.permission.key(),
        permission_key,
        RefundDeskError::WrongShop
    );
    require!(
        ctx.accounts.permission.bump == permission_bump,
        RefundDeskError::WrongShop
    );
    let order_id_seed = ctx.accounts.order.order_id.to_le_bytes();
    let (order_key, order_bump) = Pubkey::find_program_address(
        &[ORDER_SEED, ctx.accounts.shop.key().as_ref(), &order_id_seed],
        ctx.program_id,
    );
    require_keys_eq!(
        ctx.accounts.order.key(),
        order_key,
        RefundDeskError::WrongShop
    );
    require!(
        ctx.accounts.order.bump == order_bump,
        RefundDeskError::WrongShop
    );
    let p = &mut ctx.accounts.permission;
    let o = &mut ctx.accounts.order;
    require!(p.active, RefundDeskError::PermissionRevoked);
    require!(
        p.revision == expected_permission_revision,
        RefundDeskError::StalePermission
    );
    require!(!o.settled, RefundDeskError::AlreadySettled);
    require!(now < o.refund_deadline, RefundDeskError::RefundWindowClosed);
    require!(amount > 0, RefundDeskError::InvalidAmount);
    require_keys_eq!(
        ctx.accounts.payer_token.owner,
        o.payer,
        RefundDeskError::WrongRefundDestination
    );
    require_keys_eq!(
        ctx.accounts.payer_token.mint,
        ctx.accounts.shop.mint,
        RefundDeskError::WrongMint
    );
    require!(
        ctx.accounts.payer_token.key() != ctx.accounts.vault.key(),
        RefundDeskError::WrongRefundDestination
    );
    require!(
        expected_refunded == o.amount_refunded,
        RefundDeskError::StaleRefundState
    );
    let remaining = o
        .amount_paid
        .checked_sub(o.amount_refunded)
        .ok_or(RefundDeskError::ArithmeticOverflow);
    let remaining = remaining?;
    require!(amount <= remaining, RefundDeskError::OrderLimitExceeded);
    require!(
        ctx.accounts.vault.amount >= remaining,
        RefundDeskError::VaultBalanceMismatch
    );
    require!(now >= 0, RefundDeskError::ClockRegression);
    let period = (now / SECONDS_PER_DAY) as u64;
    require!(period >= p.period_index, RefundDeskError::ClockRegression);
    let spent = if period == p.period_index {
        p.spent_in_period
    } else {
        0
    };
    let next_spent = spent
        .checked_add(amount)
        .ok_or(RefundDeskError::ArithmeticOverflow)?;
    require!(
        next_spent <= p.quota_per_period,
        RefundDeskError::QuotaExceeded
    );
    let total = o
        .amount_refunded
        .checked_add(amount)
        .ok_or(RefundDeskError::ArithmeticOverflow)?;
    if period > p.period_index {
        p.period_index = period;
    }
    p.spent_in_period = next_spent;
    o.amount_refunded = total;
    let bump = [o.bump];
    let order_id_bytes = o.order_id.to_le_bytes();
    let seeds: &[&[u8]] = &[ORDER_SEED, o.shop.as_ref(), &order_id_bytes, &bump];
    let cpi = TransferChecked {
        from: ctx.accounts.vault.to_account_info(),
        mint: ctx.accounts.mint.to_account_info(),
        to: ctx.accounts.payer_token.to_account_info(),
        authority: o.to_account_info(),
    };
    token_interface::transfer_checked(
        CpiContext::new(ctx.accounts.token_program.key(), cpi).with_signer(&[seeds]),
        amount,
        ctx.accounts.mint.decimals,
    )?;
    let remain_quota = p.quota_per_period.saturating_sub(next_spent);
    emit!(events::Refunded {
        schema_version: 1,
        timestamp: now,
        shop: ctx.accounts.shop.key(),
        order: o.key(),
        order_id: o.order_id,
        payer: o.payer,
        support: ctx.accounts.support.key(),
        amount,
        total_refunded: total,
        period_index: period,
        spent_in_period: next_spent,
        remaining_quota: remain_quota,
        permission_revision: p.revision
    });
    Ok(())
}
