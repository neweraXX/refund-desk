use crate::{
    constants::*,
    errors::RefundDeskError,
    events,
    state::{Shop, SupportPermission},
};
use anchor_lang::prelude::*;

#[derive(Accounts)]
#[instruction(authority: Pubkey)]
pub struct AddSupport<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(has_one=owner @ RefundDeskError::WrongAuthority, constraint=shop.schema_version==1 @ RefundDeskError::UnsupportedAccountVersion)]
    pub shop: Account<'info, Shop>,
    #[account(init,payer=owner,space=8+SupportPermission::INIT_SPACE,seeds=[SUPPORT_SEED,shop.key().as_ref(),authority.as_ref()],bump)]
    pub permission: Account<'info, SupportPermission>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<AddSupport>, authority: Pubkey, quota_per_period: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(now >= 0, RefundDeskError::ClockRegression);
    let p = &mut ctx.accounts.permission;
    p.schema_version = 1;
    p.bump = ctx.bumps.permission;
    p.shop = ctx.accounts.shop.key();
    p.authority = authority;
    p.active = true;
    p.quota_per_period = quota_per_period;
    p.period_index = (now / SECONDS_PER_DAY) as u64;
    p.spent_in_period = 0;
    p.revision = 1;
    emit!(events::SupportAdded {
        schema_version: 1,
        timestamp: now,
        shop: p.shop,
        permission: p.key(),
        authority,
        quota_per_period,
        period_index: p.period_index,
        revision: 1
    });
    Ok(())
}
