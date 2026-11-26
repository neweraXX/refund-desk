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
| Settle / close | Sau SLICE-1 | Để sau |
| Donation / prefund / tái khởi tạo | Sau SLICE-1 | Để sau |
| Property test | Ngoài lát cắt | Để sau |
