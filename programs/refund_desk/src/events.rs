use anchor_lang::prelude::*;

#[event]
pub struct ShopCreated {
    pub schema_version: u8,
    pub timestamp: i64,
    pub shop: Pubkey,
    pub owner: Pubkey,
    pub mint: Pubkey,
    pub decimals: u8,
    pub refund_window_secs: u32,
}
#[event]
pub struct SupportAdded {
    pub schema_version: u8,
    pub timestamp: i64,
    pub shop: Pubkey,
    pub permission: Pubkey,
    pub authority: Pubkey,
    pub quota_per_period: u64,
    pub period_index: u64,
    pub revision: u64,
}
#[event]
pub struct SupportUpdated {
    pub schema_version: u8,
    pub timestamp: i64,
    pub shop: Pubkey,
    pub permission: Pubkey,
    pub authority: Pubkey,
    pub active: bool,
    pub quota_per_period: u64,
    pub period_index: u64,
    pub spent_in_period: u64,
    pub revision: u64,
}
#[event]
pub struct OrderPaid {
    pub schema_version: u8,
    pub timestamp: i64,
    pub shop: Pubkey,
    pub order: Pubkey,
    pub order_id: u64,
    pub payer: Pubkey,
    pub amount_paid: u64,
    pub paid_at: i64,
    pub refund_deadline: i64,
}
#[event]
pub struct Refunded {
    pub schema_version: u8,
    pub timestamp: i64,
    pub shop: Pubkey,
    pub order: Pubkey,
    pub order_id: u64,
    pub payer: Pubkey,
    pub support: Pubkey,
    pub amount: u64,
    pub total_refunded: u64,
    pub period_index: u64,
    pub spent_in_period: u64,
    pub remaining_quota: u64,
    pub permission_revision: u64,
}
