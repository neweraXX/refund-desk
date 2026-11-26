use crate::{constants::*, errors::RefundDeskError, events, state::Shop};
use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenInterface};

#[derive(Accounts)]
pub struct CreateShop<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(init,payer=owner,space=8+Shop::INIT_SPACE,seeds=[SHOP_SEED,owner.key().as_ref(),mint.key().as_ref()],bump)]
    pub shop: Account<'info, Shop>,
    pub mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<CreateShop>, refund_window_secs: u32) -> Result<()> {
    require!(
        (MIN_REFUND_WINDOW..=MAX_REFUND_WINDOW).contains(&refund_window_secs),
        RefundDeskError::InvalidRefundWindow
    );
    require_keys_eq!(
        ctx.accounts.token_program.key(),
        anchor_spl::token::ID,
        RefundDeskError::UnsupportedTokenProgram
    );
    require!(
        ctx.accounts.mint.decimals == DEMO_DECIMALS && ctx.accounts.mint.is_initialized,
        RefundDeskError::UnsupportedMint
    );
    require!(
        ctx.accounts.mint.key() != anchor_spl::token::spl_token::native_mint::id(),
        RefundDeskError::UnsupportedMint
    );
    let shop = &mut ctx.accounts.shop;
    shop.schema_version = 1;
    shop.bump = ctx.bumps.shop;
    shop.owner = ctx.accounts.owner.key();
    shop.mint = ctx.accounts.mint.key();
    shop.token_program = ctx.accounts.token_program.key();
    shop.mint_decimals = ctx.accounts.mint.decimals;
    shop.refund_window_secs = refund_window_secs;
    shop.next_order_id = 0;
    let now = Clock::get()?.unix_timestamp;
    emit!(events::ShopCreated {
        schema_version: 1,
        timestamp: now,
        shop: shop.key(),
        owner: shop.owner,
        mint: shop.mint,
        decimals: shop.mint_decimals,
        refund_window_secs
    });
    Ok(())
}
