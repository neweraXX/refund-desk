use anchor_lang::prelude::*;

#[event]
pub struct Pong {
    pub slot: u64,
    pub unix_timestamp: i64,
}
