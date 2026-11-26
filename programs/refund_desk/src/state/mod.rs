use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Shop {
    pub schema_version: u8,
    pub bump: u8,
    pub owner: Pubkey,
    pub mint: Pubkey,
    pub token_program: Pubkey,
    pub mint_decimals: u8,
    pub refund_window_secs: u32,
    pub next_order_id: u64,
}
#[account]
#[derive(InitSpace)]
pub struct SupportPermission {
    pub schema_version: u8,
    pub bump: u8,
    pub shop: Pubkey,
    pub authority: Pubkey,
    pub active: bool,
    pub quota_per_period: u64,
    pub period_index: u64,
    pub spent_in_period: u64,
    pub revision: u64,
}
#[account]
#[derive(InitSpace)]
pub struct Order {
    pub schema_version: u8,
    pub bump: u8,
    pub vault_bump: u8,
    pub shop: Pubkey,
    pub payer: Pubkey,
    pub order_id: u64,
    pub amount_paid: u64,
    pub amount_refunded: u64,
    pub settled_amount: u64,
    pub paid_at: i64,
    pub refund_deadline: i64,
    pub settled: bool,
}
