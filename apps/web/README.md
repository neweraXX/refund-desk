# Chạy demo RefundDesk local trên devnet

Trang này tạo giao dịch thật trên Solana devnet. DemoUSD chỉ là token thử nghiệm, không có giá trị USD. Program phải được deploy đúng ID trong Anchor/IDL trước khi bắt đầu.

## Chuẩn bị và chạy

1. Cần Docker runner đang hoạt động, file `keys/devnet-deployer.json` có SOL devnet, và program RefundDesk đã deploy. Slice này không deploy program.
2. Cài package: `make NET=1 web-install`. `NET=1` chỉ bật mạng cho container cài npm.
3. Seed: `make NET=1 seed-devnet`. Script tạo mint SPL Token 6 decimals, bốn ví demo, nạp SOL và DemoUSD, rồi ghi địa chỉ public vào `deployments/devnet.json`. Chạy lại sẽ dùng lại mint/ví đã ghi và nạp số dư lên mức ban đầu.
4. Tạo `apps/web/.env.local` với biến `VITE_DEMO_WALLETS`. Giá trị là JSON map các role `owner`, `support`, `payer`, `sharedWallet` sang secret-key array tương ứng trong `keys/demo-wallets.json`. Ví dụ dạng cấu hình: `VITE_DEMO_WALLETS={"owner":[...],"support":[...],"payer":[...],"sharedWallet":[...]}`. Không đưa giá trị khóa vào chat, log hay git.
5. Chạy `make web-dev`, rồi mở `http://127.0.0.1:5173`. Trang sẽ báo rõ nếu manifest, ví hoặc program chưa sẵn sàng.

## Chạy kiểm tra

- `make web-typecheck`
- `make format-check`
- `make test-sdk`
- `make test-web`
- `make web-build`

Các target trên dùng Docker với mạng tắt. Chỉ `web-install` và `seed-devnet` cần `NET=1`.

## Giới hạn đã biết

- npm báo 12 advisory trong dependency graph, gồm `@solana/web3.js` v1, `@solana/spl-token` và `bigint-buffer`. Hiện chưa có bản sửa tương thích Anchor client 1.0.2 trong bộ version đã pin.
- `VITE_DEMO_WALLETS` được nhúng vào bundle trình duyệt. Đây chỉ là bản tự kiểm local; tuyệt đối không publish. Bản public cần ví tạm trong browser và API cấp tiền.
- Devnet RPC có thể chậm hoặc từ chối request. Giao dịch thử sai được gửi với `skipPreflight=true`, tốn phí devnet và chỉ được xem là đúng khi mã lỗi thật khớp lỗi mong đợi.
- Payer được seed 1,000 DemoUSD để có thể chạy lại nhiều order trong cùng shop; shared wallet có 100 DemoUSD và được nạp lại từ payer cho kịch bản cách cũ.
