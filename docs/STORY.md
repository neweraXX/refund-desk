# RefundDesk — câu chuyện demo (bản nháp 26/11/2026)

> Nhân vật là **minh hoạ** (không phải người thật, chưa phỏng vấn). Phần "cách hiện tại" dựa trên tài liệu công khai, có link.

## Ba câu đầu (dùng cho README, video, bài đăng)
1. **Mai bán khoá học thiết kế, nhận USDC trên Solana; khách đòi hoàn lúc 2 giờ sáng giờ của cô, nhân viên ca đêm không hoàn được nếu không cầm khoá ví có tiền của shop.**
2. **RefundDesk cho nhân viên hoàn tiền mà không cần khoá ví: tiền chỉ được về đúng ví khách đã trả, không quá số còn lại của đơn, không quá hạn mức trong ngày — Mai thu hồi quyền lúc nào cũng được.**
3. **Bằng chứng: chương trình trên Solana devnet tự từ chối giao dịch sai — bạn tự bấm thử trong 60 giây, mọi giao dịch có link Explorer.**

## Nhân vật và câu nói
- **Mai** (chủ shop): *"Tôi muốn Tuấn xử lý hoàn tiền ca đêm, nhưng không muốn đưa cậu ấy chìa khoá cả cái ví."*
- **Tuấn** (support ca đêm, khác múi giờ): *"Khách chờ 8 tiếng chỉ để được hoàn 20 đô."*
- **Khách**: trả 100 USDC, xin hoàn 20 vì một phần khoá học lỗi.

## Cách hiện tại hỏng ở đâu (có nguồn)
- Cổng thanh toán Solana phổ biến (MoonPay Commerce, trước là Helio): vai trò Collaborator **không được hoàn tiền**; hoàn tiền phải là owner/admin và phải kết nối **ví tự giữ khoá có sẵn tiền**. [team roles](https://docs.hel.io/docs/team-roles) · [Shopify plugin](https://docs.hel.io/docs/solana-pay-shopify-plugin)
- Solana Pay: ví hoàn tiền phải có đủ tiền, nếu không giao dịch hoàn thất bại. [refunds](https://commercedocs.solanapay.com/merchants/refunds)
- ⇒ Mai chỉ có 2 lựa chọn: **(a)** đưa Tuấn khoá ví có tiền → Tuấn chuyển đi đâu cũng được; **(b)** tự thức dậy hoàn → khách chờ.

## Cùng một đầu vào, hai kết cục (khoảnh khắc chính của demo)
Đầu vào: đơn 100 USDC, Tuấn gõ "hoàn 100" nhưng dán **ví của chính mình** (cố ý hoặc dán nhầm).

| | Cách cũ: ví chung | RefundDesk |
|---|---|---|
| Tuấn gửi 100 về ví Tuấn | ✅ **Thành công** — shop mất 100, không gì ngăn | ❌ **Bị chặn**: "Chỉ được hoàn về ví đã thanh toán" — tiền không rời két |
| Tuấn hoàn 20 đúng ví khách | ✅ | ✅ khách +20, két còn 80, hạn mức Tuấn còn 10 |
| Hoàn thêm 15 | ✅ (không có hạn mức) | ❌ "Vượt hạn mức hôm nay" |
| Mai thu hồi quyền rồi Tuấn thử lại | Không thu hồi được nếu không đổi ví | ❌ "Chủ shop đã thu hồi quyền" |

Cột "cách cũ" chạy **thật trên devnet** bằng một lệnh chuyển token thường từ ví chung (không phải ảnh minh hoạ), ghi rõ nhãn "mô phỏng cách cũ".

## Năm khung video (< 3 phút)
1. **Mai + câu nói** (0–20s): vấn đề bằng lời thường, không thuật ngữ.
2. **Cách cũ** (20–50s): ví chung, Tuấn gửi 100 về ví mình → thành công. "Đây là rủi ro hôm nay."
3. **Cùng thao tác với RefundDesk** (50–90s): bị chặn, số dư không đổi; hoàn 20 đúng khách → chạy.
4. **Giới hạn + thu hồi** (90–130s): vượt hạn mức bị chặn; Mai thu hồi → thử lại bị chặn. Mở Explorer.
5. **Bằng chứng** (130–170s): khách được bảo vệ (tiền khoá trong thời gian hoàn), test tấn công, link tự thử, giới hạn trung thực (không chống thông đồng).

## Giới hạn nói thẳng
- Không chống Tuấn thông đồng với khách (khách nhận hoàn rồi chuyển lại cho Tuấn) — hạn mức chỉ giới hạn thiệt hại.
- Không quyết định khách có xứng đáng được hoàn; chỉ ép luật chuyển tiền.
- Chưa phỏng vấn chủ shop thật; nhu cầu dựa trên tài liệu cổng thanh toán.
