use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;

declare_id!("HPQs6iKJhxffEqymYxcXoE2MGV3zm1CrD7kGkCF6Naux");

#[program]
pub mod refund_desk {
    use super::*;

    /// Temporary M0 preflight instruction. M1 replaces this placeholder.
    pub fn ping(ctx: Context<Ping>) -> Result<()> {
        let clock = Clock::get()?;
        emit!(events::Pong { slot: clock.slot, unix_timestamp: clock.unix_timestamp });
        let _ = ctx;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Ping {}
