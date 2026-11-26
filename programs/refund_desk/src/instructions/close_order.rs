use crate::{
    constants::{ORDER_SEED, SHOP_SEED, VAULT_SEED},
    errors::RefundDeskError,
    events,
    state::{Order, Shop},
};
use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    self, CloseAccount, Mint, TokenAccount, TokenInterface, TransferChecked,
};

#[derive(Accounts)]
pub struct CloseOrder<'info> {
    #[account(seeds=[SHOP_SEED, shop.owner.as_ref(), shop.mint.as_ref()], bump=shop.bump)]
    pub shop: Account<'info, Shop>,
    #[account(mut, close=rent_recipient, seeds=[ORDER_SEED, shop.key().as_ref(), &order.order_id.to_le_bytes()], bump=order.bump, has_one=shop @ RefundDeskError::WrongShop)]
    pub order: Account<'info, Order>,
    #[account(mut, seeds=[VAULT_SEED, order.key().as_ref()], bump=order.vault_bump)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    /// CHECK: Pinned to the immutable order payer; receives only account lamports.
    #[account(mut, address=order.payer @ RefundDeskError::WrongAuthority)]
    pub rent_recipient: UncheckedAccount<'info>,
    #[account(mut)]
    pub merchant_token: InterfaceAccount<'info, TokenAccount>,
    pub mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
}

pub fn handler(ctx: Context<CloseOrder>) -> Result<()> {
    require!(ctx.accounts.order.settled, RefundDeskError::OrderNotSettled);
    let now = Clock::get()?.unix_timestamp;
    require!(
        now >= ctx.accounts.order.refund_deadline,
        RefundDeskError::RefundWindowOpen
    );
    let accounted = ctx
        .accounts
        .order
        .amount_refunded
        .checked_add(ctx.accounts.order.settled_amount)
        .ok_or(RefundDeskError::ArithmeticOverflow)?;
    require!(
        ctx.accounts.order.amount_paid == accounted,
        RefundDeskError::VaultBalanceMismatch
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

    let dust_swept = ctx.accounts.vault.amount;
    if dust_swept > 0 {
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
            dust_swept,
            ctx.accounts.mint.decimals,
        )?;
        ctx.accounts.vault.reload()?;
    }
    require!(
        ctx.accounts.vault.amount == 0,
        RefundDeskError::VaultBalanceMismatch
    );
    let order = &ctx.accounts.order;
    let bump = [order.bump];
    let order_id = order.order_id.to_le_bytes();
    let seeds: &[&[u8]] = &[ORDER_SEED, order.shop.as_ref(), &order_id, &bump];
    let vault_lamports = ctx.accounts.vault.to_account_info().lamports();
    let order_lamports = order.to_account_info().lamports();
    token_interface::close_account(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            CloseAccount {
                account: ctx.accounts.vault.to_account_info(),
                destination: ctx.accounts.rent_recipient.to_account_info(),
                authority: order.to_account_info(),
            },
        )
        .with_signer(&[seeds]),
    )?;
    emit!(events::OrderClosed {
        schema_version: 1,
        timestamp: now,
        shop: ctx.accounts.shop.key(),
        order: ctx.accounts.order.key(),
        order_id: order.order_id,
        payer: order.payer,
        amount_paid: order.amount_paid,
        amount_refunded: order.amount_refunded,
        settled_amount: order.settled_amount,
        dust_swept,
        order_lamports,
        vault_lamports,
    });
    Ok(())
}
