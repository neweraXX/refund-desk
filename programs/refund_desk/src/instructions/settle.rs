use crate::{
    constants::{ORDER_SEED, SHOP_SEED, VAULT_SEED},
    errors::RefundDeskError,
    events,
    state::{Order, Shop},
};
use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(seeds=[SHOP_SEED, shop.owner.as_ref(), shop.mint.as_ref()], bump=shop.bump)]
    pub shop: Account<'info, Shop>,
    #[account(mut, seeds=[ORDER_SEED, shop.key().as_ref(), &order.order_id.to_le_bytes()], bump=order.bump, has_one=shop @ RefundDeskError::WrongShop)]
    pub order: Account<'info, Order>,
    #[account(mut, seeds=[VAULT_SEED, order.key().as_ref()], bump=order.vault_bump)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut)]
    pub merchant_token: InterfaceAccount<'info, TokenAccount>,
    pub mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
}

pub fn handler(ctx: Context<Settle>) -> Result<()> {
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
        ctx.accounts.order.shop,
        ctx.accounts.shop.key(),
        RefundDeskError::WrongShop
    );
    require_keys_eq!(
        ctx.accounts.vault.owner,
        ctx.accounts.order.key(),
        RefundDeskError::InvalidVault
    );
    require_keys_eq!(
        ctx.accounts.vault.mint,
        ctx.accounts.mint.key(),
        RefundDeskError::InvalidVault
    );
    require_keys_eq!(
        ctx.accounts.merchant_token.owner,
        ctx.accounts.shop.owner,
        RefundDeskError::WrongMerchantDestination
    );
    require_keys_eq!(
        ctx.accounts.merchant_token.mint,
        ctx.accounts.mint.key(),
        RefundDeskError::WrongMerchantDestination
    );
    require!(
        ctx.accounts.merchant_token.key() != ctx.accounts.vault.key(),
        RefundDeskError::WrongMerchantDestination
    );

    let now = Clock::get()?.unix_timestamp;
    require!(
        now >= ctx.accounts.order.refund_deadline,
        RefundDeskError::RefundWindowOpen
    );
    require!(!ctx.accounts.order.settled, RefundDeskError::AlreadySettled);
    let principal = ctx
        .accounts
        .order
        .amount_paid
        .checked_sub(ctx.accounts.order.amount_refunded)
        .ok_or(RefundDeskError::ArithmeticOverflow)?;
    require!(
        ctx.accounts.vault.amount >= principal,
        RefundDeskError::VaultBalanceMismatch
    );
    let total_transferred = ctx.accounts.vault.amount;
    let surplus = total_transferred
        .checked_sub(principal)
        .ok_or(RefundDeskError::ArithmeticOverflow)?;

    if total_transferred > 0 {
        let order = &ctx.accounts.order;
        let bump = [order.bump];
        let order_id = order.order_id.to_le_bytes();
        let seeds: &[&[u8]] = &[ORDER_SEED, order.shop.as_ref(), &order_id, &bump];
        token_interface::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.vault.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.merchant_token.to_account_info(),
                    authority: order.to_account_info(),
                },
            )
            .with_signer(&[seeds]),
            total_transferred,
            ctx.accounts.mint.decimals,
        )?;
    }
    ctx.accounts.order.settled_amount = principal;
    ctx.accounts.order.settled = true;
    emit!(events::OrderSettled {
        schema_version: 1,
        timestamp: now,
        shop: ctx.accounts.shop.key(),
        order: ctx.accounts.order.key(),
        order_id: ctx.accounts.order.order_id,
        principal,
        surplus,
        total_transferred,
        merchant: ctx.accounts.shop.owner,
    });
    Ok(())
}
