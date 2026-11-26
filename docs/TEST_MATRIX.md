# Test matrix — RefundDesk

| Threat / kiểm tra | Test thực thi `.so` | Trạng thái |
|---|---|---|
| Chuyển refund sang token account support; authority phải là payer | `demo_story::requested_demo_story_checks_state_and_balances`; `refund_attacks::separate_orders_share_one_daily_quota_and_wrong_destination_fails` | Pass |
| Permission/order thuộc shop khác | `refund_attacks::permission_and_order_from_another_shop_are_rejected` | Pass |
| Giả owner; sửa quyền bằng revision cũ | `permissions::permission_owner_revision_reenable_and_utc_period_rules` | Pass |
| Revoke/bật lại giữ quota; kỳ UTC mới reset; hạ quota dưới spent | `permissions::permission_owner_revision_reenable_and_utc_period_rules` | Pass |
| Payment amount 0, sai order ID, source authority sai, mint giả; counter/deadline | `payment::payment_rejects_invalid_amount_id_authority_and_mint_then_increments_id` | Pass |
| Refund replay CAS với blockhash mới; vượt phần đơn; quota nhiều đơn | `refund_attacks::compare_and_set_replay_and_order_limit_are_rejected_atomically`; `refund_attacks::separate_orders_share_one_daily_quota_and_wrong_destination_fails` | Pass |
| Stale permission revision khi refund | `refund_attacks::refund_with_stale_permission_revision_is_rejected_atomically` | Pass |
| Deadline-1 thành công, tại deadline bị từ chối | `refund_attacks::refund_is_allowed_before_deadline_and_rejected_at_deadline` | Pass |
| Token-2022 không được nhận | `refund_attacks::token_2022_program_is_rejected_as_non_classic` | Pass |
| Account giả, owner/discriminator/version sai; overflow; clock lùi | Chưa có test riêng | Chưa kiểm chứng |
| Settle tại deadline, bất kỳ fee payer, destination merchant và lần hai | `settlement::settle_deadline_permissions_destination_and_replay`; `settlement::settle_checks_merchant_and_refund_after_settle_is_rejected_first_as_already_settled` | Pass |
| Close trước settle, sai rent recipient, trả rent cho payer, đóng Order/vault | `settlement::close_requires_settlement_and_payer_rent_recipient_then_returns_both_rents` | Pass |
| Donation trước/sau settle, không tăng refund allowance, sweep và bảo toàn tiền `u128` | `settlement::donations_before_and_after_settlement_are_swept_without_changing_refund_allowance_and_conserve_funds` | Pass |
| Đóng Order rồi dùng lại ID cũ; prefund PDA | Stale ID: `settlement::close_requires_settlement_and_payer_rent_recipient_then_returns_both_rents`; prefund: chưa kiểm chứng | Một phần |
| Property test | Ngoài lát cắt | Để sau |
