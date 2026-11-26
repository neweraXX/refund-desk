25/11/2026 — làm TRƯỚC hackathon (27–29/11): M0 preflight

- Dựng Anchor workspace, sinh Program ID bằng `solana-keygen`, đồng bộ bằng `anchor keys sync`; thêm instruction `ping()` và event `Pong` làm placeholder M0 (M1 sẽ thay thế).
- Build SBF + IDL thành công với Anchor CLI 1.0.2; lượt build cuối không mạng mất khoảng 1 phút 2 giây trong container amd64 giả lập trên Mac ARM.
- LiteSVM chạy `.so` đã build: 3/3 smoke test pass offline; lượt chạy sau compile mất khoảng 6 giây, thời gian thực thi test 0.70 giây.
- Xác nhận SPL Token classic chạy offline trong LiteSVM: mint 6 decimals, hai token account, `transfer_checked` 10 đơn vị.
- Doctor thực tế: Anchor CLI 1.0.2; Solana CLI 3.1.10; rustc/cargo 1.95.0; platform-tools v1.52 (rustc 1.89.0); x86_64.
- Lệch kế hoạch: LiteSVM 0.8.2 không resolve với Anchor 1.0.2 do yêu cầu `solana-sdk-ids ~3.0` xung đột với Anchor 1.0.2 yêu cầu 3.1.0. LiteSVM 0.9.0 cũng không resolve test graph: nó buộc `solana-instruction ~3.1`, xung đột `solana-system-interface 3.3.0` cần `^3.5.0`. Dùng LiteSVM 0.10.0, bản gần nhất đã resolve và chạy đủ 3 test offline; anchor-lang/anchor-spl vẫn pin 1.0.2. Dùng SPL Token 9.0.0 và Solana SDK 3.0.0 cho test crate để khớp API; `anchor-spl` bật feature thực tế `spl-token-interface` (không có feature `token_interface`).
- Build `anchor build` yêu cầu bật `overflow-checks` và `idl-build`; hai mục này đã được khai báo trong Cargo.toml.

26/11/2026 — hoàn thành SLICE-1

- Thay placeholder M0 bằng `create_shop`, `add_support`, `set_support`, `pay_order`, `refund`; mỗi instruction có module riêng. `ping`/`Pong` bị loại bỏ.
- `build.sh` pass offline, sinh `.so` và IDL. Anchor/SBF có in cảnh báo stack từ proc-macro `anchor-syn` đã ghim 1.0.2; crate RefundDesk không còn warning Rust `cfg` riêng.
- LiteSVM chạy `.so` thật: 9/9 integration test pass offline, gồm câu chuyện demo, owner/revision/quota UTC, payment, replay CAS qua blockhash mới, order limit, quota đa đơn, deadline-1/deadline, Token-2022 và permission/order từ shop khác. Test runner cuối khoảng 10 giây trong container amd64 giả lập (2.31 giây thời gian test thực thi).
- LiteSVM 0.10.0 và bộ version Anchor đã ghim từ M0 được giữ nguyên; không thêm crate.
- Chưa nằm trong lát cắt: settle/close, donation/prefund, account giả/owner/discriminator/version, overflow/clock regression và property test.

27/11/2026 — hoàn thiện vòng đời SETTLE-CLOSE (làm TRONG hackathon)

- Thêm `settle` cho fee payer bất kỳ sau deadline; chuyển toàn bộ vault cho token account của merchant, chỉ ghi principal vào `settled_amount` và phát `OrderSettled`.
- Thêm `close_order`: yêu cầu đã settle và đúng rent recipient là payer; sweep donation còn lại, đóng vault và Order, phát `OrderClosed`.
- Bỏ hai lần tự tìm PDA lặp lại trong `refund`; giữ Anchor seed checks và kiểm quan hệ shop.
- LiteSVM chạy `.so` thật: 13/13 integration test pass offline, trong đó 4 test settlement/close/donation, kiểm lỗi có tên và bảo toàn lamports/token. CU của kịch bản vòng đời nằm trong `docs/COMPUTE_UNITS.md`.
- SDK thêm `buildSettle` và `buildCloseOrder` cùng test account/PDA; IDL cập nhật qua build.
- Lệch so với kiến trúc: test prefund PDA chưa được bổ sung; destination/vault authority và mint được kiểm trong handler để trả lỗi nghiệp vụ có tên.
