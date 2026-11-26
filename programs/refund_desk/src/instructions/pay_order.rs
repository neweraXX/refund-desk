use crate::{
    constants::*,
    errors::RefundDeskError,
    events,
    state::{Order, Shop},
};
use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

#[derive(Accounts)]
pub struct PayOrder<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut,constraint=shop.schema_version==1 @ RefundDeskError::UnsupportedAccountVersion)]
    pub shop: Account<'info, Shop>,
    #[account(init,payer=payer,space=8+Order::INIT_SPACE,seeds=[ORDER_SEED,shop.key().as_ref(),&shop.next_order_id.to_le_bytes()],bump)]
    pub order: Account<'info, Order>,
    #[account(init,payer=payer,token::mint=mint,token::authority=order,token::token_program=token_program,seeds=[VAULT_SEED,order.key().as_ref()],bump)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut)]
    pub payer_token: InterfaceAccount<'info, TokenAccount>,
    pub mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<PayOrder>, expected_order_id: u64, amount: u64) -> Result<()> {
    require!(amount > 0, RefundDeskError::InvalidAmount);
    require!(
        expected_order_id == ctx.accounts.shop.next_order_id,
        RefundDeskError::StaleOrderId
    );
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
    require_keys_eq!(
        ctx.accounts.payer_token.owner,
        ctx.accounts.payer.key(),
        RefundDeskError::WrongPayerTokenAccount
    );
    require_keys_eq!(
        ctx.accounts.payer_token.mint,
        ctx.accounts.shop.mint,
        RefundDeskError::WrongMint
    );
    require!(
        ctx.accounts.payer_token.key() != ctx.accounts.vault.key(),
        RefundDeskError::InvalidVault
    );
    let now = Clock::get()?.unix_timestamp;
    require!(now >= 0, RefundDeskError::ClockRegression);
    let deadline = now
        .checked_add(ctx.accounts.shop.refund_window_secs as i64)
        .ok_or(RefundDeskError::ArithmeticOverflow)?;
    let next = ctx
        .accounts
        .shop
        .next_order_id
        .checked_add(1)
        .ok_or(RefundDeskError::ArithmeticOverflow)?;
    let order = &mut ctx.accounts.order;
    order.schema_version = 1;
    order.bump = ctx.bumps.order;
    order.vault_bump = ctx.bumps.vault;
    order.shop = ctx.accounts.shop.key();
    order.payer = ctx.accounts.payer.key();
    order.order_id = expected_order_id;
    order.amount_paid = amount;
    order.amount_refunded = 0;
    order.settled_amount = 0;
    order.paid_at = now;
    order.refund_deadline = deadline;
    order.settled = false;
    let cpi = TransferChecked {
        from: ctx.accounts.payer_token.to_account_info(),
        mint: ctx.accounts.mint.to_account_info(),
        to: ctx.accounts.vault.to_account_info(),
        authority: ctx.accounts.payer.to_account_info(),
    };
    token_interface::transfer_checked(
        CpiContext::new(ctx.accounts.token_program.key(), cpi),
        amount,
        ctx.accounts.mint.decimals,
    )?;
    ctx.accounts.vault.reload()?;
    require!(
        ctx.accounts.vault.amount == amount,
        RefundDeskError::VaultBalanceMismatch
    );
    ctx.accounts.shop.next_order_id = next;
    emit!(events::OrderPaid {
        schema_version: 1,
        timestamp: now,
        shop: ctx.accounts.shop.key(),
        order: order.key(),
        order_id: expected_order_id,
        payer: order.payer,
        amount_paid: amount,
        paid_at: now,
        refund_deadline: deadline
    });
    Ok(())
}
