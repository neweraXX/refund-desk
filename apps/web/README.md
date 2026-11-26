# Chạy demo RefundDesk local trên devnet

## Story mode

Story mode là component sinh bằng v0 (commit gốc `05e22c1`), sau đó được chỉnh tay để dùng dữ liệu giao dịch devnet của demo. Trước khi chạy, nội dung hiển thị dữ liệu minh hoạ; sau khi đủ các bước và chữ ký giao dịch, Story mode chuyển sang số dư, lỗi đã giải mã và liên kết Explorer thật.

Trang này tạo giao dịch thật trên Solana devnet. DemoUSD chỉ là token thử nghiệm, không có giá trị USD. Program phải được deploy đúng ID trong Anchor/IDL trước khi bắt đầu.

## Chuẩn bị và chạy

1. Cần Docker runner đang hoạt động, file `keys/devnet-deployer.json` có SOL devnet, và program RefundDesk đã deploy. Slice này không deploy program.
2. Cài package: `make NET=1 web-install`. `NET=1` chỉ bật mạng cho container cài npm.
3. Seed: `make NET=1 seed-devnet`. Script tạo mint SPL Token 6 decimals, các ví cố định `funder`, `payer`, `sharedWallet`, nạp SOL và giữ tối thiểu 1,000 DemoUSD cho payer/sharedWallet. Nếu funder có dưới 0.2 SOL, deployer nạp 0.5 SOL. Chạy lại dùng lại mint/ví và chỉ bù số dư còn thiếu.
4. Tạo `apps/web/.env.local` với biến `VITE_DEMO_WALLETS`. Giá trị là JSON map các role `funder`, `payer`, `sharedWallet` sang secret-key array tương ứng trong `keys/demo-wallets.json`. Ví dụ dạng cấu hình: `VITE_DEMO_WALLETS={"funder":[...],"payer":[...],"sharedWallet":[...]}`. Owner và support được sinh mới trong bộ nhớ mỗi phiên, không lưu vào localStorage hoặc URL. Không đưa giá trị khóa vào chat, log hay git.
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
- Mỗi lần bắt đầu/đặt lại, browser sinh owner và support mới, funder nạp 0.01 SOL cho mỗi ví, rồi tạo shop mới. Khi reload, trang tự khởi tạo lượt mới sau khi manifest và ví sẵn sàng.
- Payer và sharedWallet mỗi ví được seed tối thiểu 1,000 DemoUSD. Kịch bản cách cũ chuyển từ sharedWallet sang ATA support của phiên; nếu sharedWallet thiếu 100 DemoUSD, chạy lại `make NET=1 seed-devnet`.
