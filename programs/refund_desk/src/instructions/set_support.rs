use crate::{
    constants::*,
    errors::RefundDeskError,
    events,
    state::{Shop, SupportPermission},
};
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct SetSupport<'info> {
    pub owner: Signer<'info>,
    #[account(has_one=owner @ RefundDeskError::WrongAuthority, constraint=shop.schema_version==1 @ RefundDeskError::UnsupportedAccountVersion)]
    pub shop: Account<'info, Shop>,
    #[account(mut,seeds=[SUPPORT_SEED,shop.key().as_ref(),permission.authority.as_ref()],bump=permission.bump,has_one=shop @ RefundDeskError::WrongShop,constraint=permission.schema_version==1 @ RefundDeskError::UnsupportedAccountVersion)]
    pub permission: Account<'info, SupportPermission>,
}

pub fn handler(
    ctx: Context<SetSupport>,
    active: bool,
    quota_per_period: u64,
    expected_revision: u64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(now >= 0, RefundDeskError::ClockRegression);
    let p = &mut ctx.accounts.permission;
    require!(
        expected_revision == p.revision,
        RefundDeskError::StalePermission
    );
    let period = (now / SECONDS_PER_DAY) as u64;
    require!(period >= p.period_index, RefundDeskError::ClockRegression);
    if period > p.period_index {
        p.period_index = period;
        p.spent_in_period = 0;
    }
    p.active = active;
    p.quota_per_period = quota_per_period;
    p.revision = p
        .revision
        .checked_add(1)
        .ok_or(RefundDeskError::ArithmeticOverflow)?;
    emit!(events::SupportUpdated {
        schema_version: 1,
        timestamp: now,
        shop: p.shop,
        permission: p.key(),
        authority: p.authority,
        active,
        quota_per_period,
        period_index: p.period_index,
        spent_in_period: p.spent_in_period,
        revision: p.revision
    });
    Ok(())
}
