use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;
pub(crate) use instructions::add_support::__client_accounts_add_support;
pub(crate) use instructions::create_shop::__client_accounts_create_shop;
pub(crate) use instructions::pay_order::__client_accounts_pay_order;
pub(crate) use instructions::refund::__client_accounts_refund;
pub(crate) use instructions::set_support::__client_accounts_set_support;
pub use instructions::{
    add_support::AddSupport, create_shop::CreateShop, pay_order::PayOrder, refund::Refund,
    set_support::SetSupport,
};

declare_id!("HPQs6iKJhxffEqymYxcXoE2MGV3zm1CrD7kGkCF6Naux");

#[program]
pub mod refund_desk {
    use super::*;

    pub fn create_shop(ctx: Context<CreateShop>, refund_window_secs: u32) -> Result<()> {
        instructions::create_shop::handler(ctx, refund_window_secs)
    }

    pub fn add_support(
        ctx: Context<AddSupport>,
        authority: Pubkey,
        quota_per_period: u64,
    ) -> Result<()> {
        instructions::add_support::handler(ctx, authority, quota_per_period)
    }

    pub fn set_support(
        ctx: Context<SetSupport>,
        active: bool,
        quota_per_period: u64,
        expected_revision: u64,
    ) -> Result<()> {
        instructions::set_support::handler(ctx, active, quota_per_period, expected_revision)
    }

    pub fn pay_order(ctx: Context<PayOrder>, expected_order_id: u64, amount: u64) -> Result<()> {
        instructions::pay_order::handler(ctx, expected_order_id, amount)
    }

    pub fn refund(
        ctx: Context<Refund>,
        amount: u64,
        expected_refunded: u64,
        expected_permission_revision: u64,
    ) -> Result<()> {
        instructions::refund::handler(ctx, amount, expected_refunded, expected_permission_revision)
    }
}
