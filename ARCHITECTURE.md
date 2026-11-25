# ARCHITECTURE.md — RefundDesk

> **Trạng thái:** bản thiết kế v1 do Codex viết (phiên `01a212ca…`, 25/11/2026), Claude phản biện và chốt các sửa đổi ở mục 0 bên dưới. **Mục 0 ghi đè các mục sau nếu mâu thuẫn.** Chưa build gì ngoài spike toolchain.

## 0. Quyết định sau phản biện (Claude, 25/11/2026)

| # | Thiết kế gốc | Chốt lại | Lý do |
|---|---|---|---|
| D1 | API cấp tiền dùng Upstash Redis + challenge ba khóa ký | **Bỏ Redis và challenge.** Chống cấp trùng bằng chính trạng thái on-chain: API kiểm ví đích chưa có SOL/DemoUSD rồi mới cấp; hạn mức theo IP trong bộ nhớ; tổng thiệt hại tối đa = số dư pool (nhỏ, devnet) + công tắc tắt API | Challenge không chặn được kẻ phá (họ tự sinh khóa mới); Redis thêm 1 tài khoản, 1 secret, 1 điểm hỏng. Pool devnet nhỏ đã là trần thiệt hại |
| D2 | Shop demo cửa sổ hoàn 90 giây cho cả Judge mode | **Judge mode: 300 giây. Video: 90 giây.** Phần settle trong Judge mode minh họa bằng **1 đơn seed sẵn đã hết hạn** (ghi rõ là đơn khác) | Giám khảo thao tác chậm sẽ bị hết hạn giữa chừng → tưởng app lỗi |
| D3 | Ví thật (wallet adapter) và Judge mode cùng mức "phải giữ" | **Judge mode ưu tiên trước; ví thật sau** (vẫn làm, nhưng cắt được nếu trễ) | Giám khảo vòng 2 kiểm live qua Judge mode; ví thật chủ yếu là bằng chứng "dùng thật được" |
| D4 | `CARGO_HOME` mặc định | **Mọi lệnh Docker đặt `CARGO_HOME=/work/.cargo-home`** (gitignore) | Spike: image để CARGO_HOME trong /tmp của container → mỗi lần chạy tải lại crate và cần mạng; đặt trong /work thì chạy `--network none` được (đã kiểm) |
| D5 | Toolchain image gốc | Dùng **`refund-desk-anchor:1.0.2`** từ `docker/anchor.Dockerfile` (gốc digest ở mục 10.3, mở quyền cho user thường) | Image gốc cài dưới /root quyền 700, không chạy được bằng user thường (rule bảo mật: container non-root) |
| D6 | Hosting Vercel | **Giữ Vercel** cho static + 1 function cấp tiền — **cần tác giả tạo tài khoản** (Claude không tạo account). Dự phòng: Render (tác giả đã có) nhưng free tier ngủ ~50 giây khi cold start | Không ngủ là quan trọng khi giám khảo bấm thử |
| D7 | Thứ tự M0→M11 và lịch 25–29/11 | Giữ thứ tự. Thực tế bắt đầu tối 25/11; **cổng chặn**: hết 26/11 phải xong M0–M4 (program + test refund). Trễ thì cắt theo danh sách 11 + D3 | 45–57 giờ công là sát; cần mốc kiểm cứng |

Số đo spike thật (25/11, Mac M-series, giả lập amd64): build lần đầu 3m30, build lại ~3m, compile test ~5m; build/test chạy được không cần mạng. Vượt ngưỡng "warm build > 5 phút" ở mục 10.4 thì chuyển vòng build/test program sang runner x86 (GitHub Actions).


## 1. Tóm tắt và tên sản phẩm

1. Shop nhận thanh toán stablecoin vào **escrow**: nơi giữ tiền mà program chỉ cho chuyển theo luật đã định.
2. Support được hoàn tiền về đúng ví đã thanh toán, không vượt phần còn lại của đơn và quota được cấp.
3. Owner sửa hoặc thu hồi quyền; giao dịch refund xử lý sau thay đổi phải dùng quyền mới nhất.
4. Tiền từng đơn bị khóa đến hết `refund window`; sau đó phần chưa hoàn mới được chuyển cho merchant.
5. MVP chạy trên devnet, có test tấn công, frontend công khai và Judge mode dùng ví devnet tạm.

Tên đề xuất:

- **RefundDesk** — chọn làm tên làm việc; diễn đạt đúng nghiệp vụ support.
- **BoundRefund** — nhấn mạnh quyền hoàn có giới hạn.
- **ShopReturn** — dễ hiểu với chủ shop, nhưng khá chung.

Đây là thiết kế ngày **25/11/2026**, chưa triển khai hoặc chạy kiểm thử. Đầu vào là `PROGRESS.md`, mục M4 trong `out-brainstorm-r2.md` và yêu cầu phiên này. Yêu cầu stablecoin thay thế lựa chọn SOL trong brainstorm cũ.

**Các quyết định chính:** vault riêng từng đơn; quota theo ngày UTC; SPL Token classic qua `token_interface`; Anchor `1.0.2`; test chính bằng Rust LiteSVM; TypeScript client từ Anchor IDL; frontend tĩnh kèm một API cấp tiền devnet riêng.

MVP có **7 instruction**, thay vì cố giữ 5 instruction của brainstorm: tách tạo quyền khỏi sửa quyền để tránh tái khởi tạo, và thêm đóng đơn để thu rent.

Phạm vi nghiệp vụ là thanh toán và quyền hoàn tiền. Việc định giá hóa đơn, giao hàng, xét lý do hoàn và giải quyết tranh chấp nằm ngoài MVP.

## 2. Ví dụ đời thực và luồng kỹ thuật

Một shop bán gói dịch vụ giá `100 DemoUSD`. Owner cấp cho nhân viên support hạn mức hoàn `30 DemoUSD/ngày UTC`. Khách yêu cầu hoàn `20 DemoUSD`.

`DemoUSD` là token test mô phỏng đơn vị stablecoin, **không có giá trị hay bảo chứng USD**.

Các thuật ngữ cần biết:

| Thuật ngữ | Cách hiểu |
|---|---|
| `Program` | Smart contract chạy trên Solana, viết bằng Rust; Anchor hỗ trợ kiểm tra account và sinh giao diện gọi. |
| `Account` | Nơi lưu dữ liệu hoặc tài sản; có thể hình dung như một bản ghi có địa chỉ riêng. |
| `Instruction` | Một yêu cầu gọi program, chẳng hạn `refund`. |
| `Transaction` | Gói chứa một hoặc nhiều instruction và các chữ ký cần thiết. |
| `Signer` | Địa chỉ đã ký giao dịch bằng khóa tương ứng. |
| `PDA` | `Program Derived Address`: địa chỉ suy ra từ các `seeds`; không có private key. Program có thể ký thay PDA khi gọi program khác. |
| `CPI` | `Cross-Program Invocation`: program gọi program khác, ở đây chủ yếu gọi Token Program để chuyển token. |
| `Rent` | SOL đặt trong account để duy trì account; phần này có thể thu lại khi đóng account đúng cách. |
| `Fee payer` | Ví trả phí giao dịch bằng SOL; có thể khác người có quyền thực hiện nghiệp vụ. |

Một transaction thành công toàn bộ hoặc rollback toàn bộ thay đổi nghiệp vụ. Transaction thất bại đã lên chain vẫn có thể tốn phí SOL. [Nguồn: Solana transaction model](https://solana.com/docs/intro/quick-start/writing-to-network).

### Luồng ví dụ

| Bước | Ai ký | Instruction và account thay đổi |
|---|---|---|
| 1. Tạo shop | Owner | `create_shop`: tạo `Shop`, cố định owner, mint và thời gian hoàn. |
| 2. Cấp quyền | Owner | `add_support`: tạo `SupportPermission`, quota `30`, đã dùng `0`. |
| 3. Khách thanh toán | Payer | `pay_order`: tạo `Order` và vault; chuyển `100` từ token account của payer vào vault; tăng bộ đếm đơn của shop. |
| 4. Thử chuyển khoản hoàn sang ví support | Support | `refund` bị từ chối vì token account nhận không thuộc payer. Tiền và quota giữ nguyên. |
| 5. Hoàn hợp lệ `20` | Support | Vault giảm `20`; payer nhận `20`; `Order.amount_refunded` tăng `20`; quota còn `10`. |
| 6. Thử hoàn thêm `15` | Support | Bị từ chối vì vượt quota còn lại, dù đơn vẫn còn `80`. |
| 7. Thu hồi quyền | Owner | `set_support(active=false)`: cập nhật quyền và tăng `revision`. |
| 8. Thử hoàn thêm `1` | Support | Giao dịch xử lý sau revoke bị từ chối. |
| 9. Hết cửa sổ hoàn | Bất kỳ fee payer nào | `settle`: chuyển `80` còn lại cho token account thuộc owner. |
| 10. Thu rent | Bất kỳ fee payer nào | `close_order`: đóng vault và `Order`; SOL rent trả về payer ban đầu. |

**Khóa tiền chưa phải quyền tự đòi hoàn:** khách biết owner không thể lấy phần tiền đang được bảo vệ trong cửa sổ hoàn. Tuy nhiên, khách chưa có instruction tự yêu cầu program hoàn tiền nếu shop từ chối.

Cấu hình đề xuất: shop thông thường dùng `86_400` giây; shop demo dùng `90` giây. Deadline được chụp vào từng đơn lúc thanh toán.

```mermaid
flowchart LR
    P["Token account của payer"] -->|"pay_order"| V["Vault riêng của Order"]
    V -->|"refund: đúng payer, đúng quota, còn hạn"| P
    V -->|"settle: đã hết hạn"| M["Token account của merchant"]
    O["Owner"] -->|"add_support / set_support"| Q["SupportPermission"]
    S["Support ký refund"] --> Q
```

## 3. Mô hình account

### 3.1. Vault theo shop hay theo đơn?

| Phương án | Ưu điểm | Chi phí và rủi ro |
|---|---|---|
| Một vault cho shop | Ít account, ít rent hơn | Phải duy trì tổng nghĩa vụ với mọi đơn chưa hết hạn; một lỗi tổng hợp có thể ảnh hưởng tiền nhiều khách; vault chung cũng tạo điểm tranh chấp ghi. |
| **Một vault cho mỗi đơn** | Tiền và deadline gắn trực tiếp với đơn; kiểm chứng dễ; đơn này không dùng tiền của đơn khác | Thêm một token account mỗi đơn; cần đóng để thu rent. |

**Chọn vault riêng từng đơn.** Chi phí rent đáng chấp nhận để giảm độ khó của phần giữ tiền. Quota vẫn dùng account chung theo nhân viên để chặn việc chia nhiều refund qua nhiều đơn.

### 3.2. Quy ước dữ liệu

- `Pubkey`: địa chỉ 32 byte.
- `u8`, `u32`, `u64`: số nguyên không âm lần lượt 1, 4, 8 byte.
- `i64`: số nguyên có dấu 8 byte, dùng cho Unix timestamp.
- `bool`: 1 byte.
- Số tiền lưu bằng đơn vị nhỏ nhất: `1 DemoUSD = 1_000_000` đơn vị.
- Account Anchor dùng Borsh, cách mã hóa dữ liệu xác định; không dùng `zero-copy`, `String` hay `Vec`.
- Dùng discriminator mặc định 8 byte: dấu nhận diện loại account.
- Kích thước dưới đây là **data account**, chưa tính metadata của Solana và SOL rent.

Dùng `InitSpace` và kiểm tra kích thước serialize trong test. [Nguồn: Anchor account space](https://www.anchor-lang.com/docs/references/space).

### 3.3. Các PDA do sản phẩm tạo

Mọi PDA đều suy ra dưới `program_id` của RefundDesk. `bump` là byte bổ sung để tìm PDA hợp lệ; lấy bump chuẩn khi tạo, lưu lại và kiểm tra khi dùng.

| Account | Seeds |
|---|---|
| `Shop` | `[b"shop", owner, mint]` |
| `SupportPermission` | `[b"support", shop, support_authority]` |
| `Order` | `[b"order", shop, order_id.to_le_bytes()]` |
| Vault token account | `[b"vault", order]` |

`order_id` dùng 8 byte **little-endian**, tức byte thấp đứng trước. SDK phải dùng đúng cách mã hóa này.

MVP có một shop cho mỗi cặp `(owner, mint)`. Không thêm `shop_id` hoặc `Config` toàn cục.

#### `Shop` — 119 byte

| Field | Kiểu | Byte | Ý nghĩa |
|---|---|---:|---|
| discriminator | `[u8; 8]` | 8 | Loại account |
| `schema_version` | `u8` | 1 | Giá trị `1` |
| `bump` | `u8` | 1 | Bump của shop |
| `owner` | `Pubkey` | 32 | Người quản lý shop, bất biến |
| `mint` | `Pubkey` | 32 | Token nhận thanh toán, bất biến |
| `token_program` | `Pubkey` | 32 | Token Program được chấp nhận |
| `mint_decimals` | `u8` | 1 | MVP yêu cầu `6` |
| `refund_window_secs` | `u32` | 4 | Cố định khi tạo shop |
| `next_order_id` | `u64` | 8 | ID đơn tiếp theo, chỉ tăng |

Owner trả rent. **Không đóng `Shop` trong MVP**: giữ bộ đếm lâu dài để ID đơn đã đóng không được dùng lại. Đây là chi phí cố định được chấp nhận, không có instruction lấy lại rent shop.

#### `SupportPermission` — 107 byte

| Field | Kiểu | Byte | Ý nghĩa |
|---|---|---:|---|
| discriminator | `[u8; 8]` | 8 | Loại account |
| `schema_version` | `u8` | 1 | Giá trị `1` |
| `bump` | `u8` | 1 | Bump của quyền |
| `shop` | `Pubkey` | 32 | Shop cấp quyền |
| `authority` | `Pubkey` | 32 | Khóa được ký refund |
| `active` | `bool` | 1 | Quyền đang hoạt động |
| `quota_per_period` | `u64` | 8 | Hạn mức mỗi ngày UTC |
| `period_index` | `u64` | 8 | Ngày UTC đang ghi nhận |
| `spent_in_period` | `u64` | 8 | Tổng đã hoàn trong ngày đó |
| `revision` | `u64` | 8 | Phiên bản quyền, tăng mỗi lần sửa |

Owner trả rent. **Không đóng quyền trong MVP**; revoke chỉ đặt `active=false`. Cách này giữ lịch sử quota và tránh đóng rồi tạo lại để xóa số đã dùng.

Support không được sửa account này trực tiếp. `refund` chỉ tăng số đã dùng và cập nhật kỳ khi cần.

#### `Order` — 124 byte

| Field | Kiểu | Byte | Ý nghĩa |
|---|---|---:|---|
| discriminator | `[u8; 8]` | 8 | Loại account |
| `schema_version` | `u8` | 1 | Giá trị `1` |
| `bump` | `u8` | 1 | Bump của đơn |
| `vault_bump` | `u8` | 1 | Bump của vault |
| `shop` | `Pubkey` | 32 | Shop nhận đơn |
| `payer` | `Pubkey` | 32 | Ví đã ký thanh toán, bất biến |
| `order_id` | `u64` | 8 | ID lấy từ shop |
| `amount_paid` | `u64` | 8 | Số token thực trả |
| `amount_refunded` | `u64` | 8 | Tổng đã hoàn |
| `settled_amount` | `u64` | 8 | Phần tiền đơn đã chuyển merchant |
| `paid_at` | `i64` | 8 | Thời điểm thanh toán |
| `refund_deadline` | `i64` | 8 | Hạn cuối được hoàn |
| `settled` | `bool` | 1 | Đã xử lý settlement |

Payer trả rent cho `Order` và vault trong `pay_order`. Khi đóng, **toàn bộ lamports thực tế của hai account trả về `order.payer`**; caller không được chọn nơi nhận.

Chỉ đóng sau deadline và sau settlement, kể cả đơn đã được hoàn toàn bộ từ trước.

### 3.4. Token account, mint và authority

Có hai nghĩa khác nhau của “owner”:

- **Program owner của account:** program được phép sửa dữ liệu account đó.
- **Token authority:** địa chỉ được phép điều khiển token bên trong; nằm trong field `TokenAccount.owner`.

Vault có program owner là Token Program, nhưng token authority là **`Order` PDA**. Owner và support đều không có private key điều khiển vault.

| Account ngoài dữ liệu Anchor | Địa chỉ và authority | Tạo/đóng/rent |
|---|---|---|
| Mint `DemoUSD` | Keypair tạo trong Docker; classic Mint, 82 byte | Script seed tạo; không đóng trong MVP |
| Vault | PDA `[b"vault", order]`; token authority = `order` | `pay_order` tạo; `close_order` đóng |
| Token account payer | Mặc định dùng ATA của payer | Payer điều khiển; RefundDesk không được đóng |
| Token account merchant | Mặc định dùng ATA của owner | Owner điều khiển; RefundDesk không được đóng |
| Ví owner/support/payer | Account ví; dữ liệu thường 0 byte | Chủ khóa điều khiển |
| Program và `ProgramData` | Loader quản lý; kích thước phụ thuộc binary | Deployment tạo; không dùng để thu rent nghiệp vụ |
| Ví và token account quỹ demo | Khóa cấp tiền riêng | Chỉ phục vụ bootstrap devnet, không là authority của shop |

**ATA — Associated Token Account** là token account mặc định được suy ra từ `(wallet, token_program, mint)`. Token thực tế nằm trong token account, không nằm trực tiếp ở account ví. [Nguồn: Solana token accounts](https://solana.com/developers/docs/tokens/basics/create-token-account).

Layout SPL classic dùng lại cho vault và các token account:

| Account | Fields và kích thước |
|---|---|
| Mint, **82 byte** | `mint_authority: COption<Pubkey>` 36; `supply: u64` 8; `decimals: u8` 1; `is_initialized: bool` 1; `freeze_authority: COption<Pubkey>` 36 |
| Token account, **165 byte** | `mint: Pubkey` 32; `owner: Pubkey` 32; `amount: u64` 8; `delegate: COption<Pubkey>` 36; `state` 1; `is_native: COption<u64>` 12; `delegated_amount: u64` 8; `close_authority: COption<Pubkey>` 36 |

`COption` trong SPL có tag 4 byte, khác `Option` của Borsh. Hai loại account SPL này không cộng discriminator Anchor.

**Destination:** SDK mặc định dùng ATA, nhưng program chấp nhận token account khác nếu đúng mint và token authority đúng payer/owner. Điều này giữ luật “đúng ví”, đồng thời tránh khóa luồng nếu ATA đã bị đổi authority. Program luôn kiểm tra authority thực tế, không suy đoán từ tên account.

### 3.5. Chọn SPL classic, dùng `token_interface`

Chọn:

- Mint do **SPL Token classic** quản lý.
- Rust dùng `InterfaceAccount<Mint>`, `InterfaceAccount<TokenAccount>` và `Interface<TokenInterface>`.
- Kiểm tra thêm `token_program == TOKEN_PROGRAM_ID` của classic trên mọi đường chuyển token.
- CPI dùng `transfer_checked`, kiểm cả mint và decimals.

`token_interface` hỗ trợ hai họ Token Program ở cấp API; điều đó **không tự chứng minh program an toàn với mọi Token-2022 extension**. [Nguồn API đúng tag Anchor 1.0.2](https://raw.githubusercontent.com/solana-foundation/anchor/v1.0.2/spl/src/token_interface.rs).

| Lựa chọn | Quyết định |
|---|---|
| SPL classic | **MVP**: chuyển đúng số đơn vị, không phải xử lý transfer fee hoặc transfer hook |
| Token-2022 không extension | Chưa nhận trong MVP |
| Token-2022 có extension | Để sau; cần policy riêng cho fee, hook, permanent delegate và các quyền khác |

Mint test tạo trên devnet, `decimals=6`, `freeze_authority=None`. Mint trước lượng đủ cho demo rồi bỏ `mint_authority`; API cấp tiền chỉ phân phối token đã có.

Mint của shop bất biến. UI phải hiện địa chỉ mint và đối chiếu manifest deployment; tên `DemoUSD` không phải bằng chứng nhận diện token.

### 3.6. Quota theo kỳ

Chọn **ngày UTC cố định**, không chọn rolling 24 giờ:

```text
period_index = unix_timestamp / 86_400

effective_spent =
    spent_in_period, nếu vẫn cùng kỳ
    0, nếu đã sang kỳ mới

remaining_quota = max(quota_per_period - effective_spent, 0)
```

- Thời gian lấy từ `Clock`, account hệ thống cung cấp thời gian on-chain.
- Refund và sửa quyền tự chuẩn hóa kỳ; không cần cron hay instruction reset.
- Cùng ngày: sửa quota, revoke hoặc bật lại quyền đều giữ số đã dùng.
- Nếu owner hạ quota xuống dưới số đã dùng, quyền còn `0`, không tạo số âm.
- Đổi quyền luôn tăng `revision`, kể cả bật lại sau revoke.
- UTC day có thể cho phép dùng hai quota sát ranh giới ngày; UI phải ghi rõ đây là quota theo ngày UTC, không phải mỗi 24 giờ trượt.

## 4. Instructions

### 4.1. Quy tắc dùng chung

Ký hiệu: `R` là đọc; `W` là ghi; `S` là signer.

Mọi instruction phải kiểm:

- Account Anchor đúng program owner, discriminator và `schema_version`.
- PDA đúng seeds/bump; các quan hệ `Order–Shop`, `Permission–Shop` khớp.
- Signer đúng authority được lưu on-chain.
- Mint, Token Program và program owner của token account nhất quán.
- Vault đúng PDA, mint, authority; không có delegate hoặc close authority ngoài thiết kế.
- Không dùng `remaining_accounts` cho CPI tùy ý.
- Mọi phép tính tiền, deadline, ID và revision dùng `checked_add`/`checked_sub`, không wrap số.

Mọi event có `schema_version` và timestamp từ `Clock`. Event phục vụ giao diện/lịch sử; authorization dựa vào account state. Chỉ ghi nhận event của transaction có kết quả thành công.

### 4.2. `create_shop(refund_window_secs: u32)`

**Signer:** owner; owner trả rent.

**Accounts:** `owner W/S`, `shop W/init`, `mint R`, `token_program R`, `system_program R`.

**Kiểm tra:**

- Shop PDA chưa được khởi tạo.
- Token Program đúng classic; mint thuộc program đó, đã initialized và có 6 decimals.
- Không nhận native mint/WSOL.
- `60 <= refund_window_secs <= 604_800`.

**Thay đổi:** tạo shop; lưu cấu hình bất biến; `next_order_id=0`.

**Event:** `ShopCreated(shop, owner, mint, decimals, refund_window_secs)`.

**Lỗi:** `InvalidRefundWindow`, `UnsupportedTokenProgram`, `UnsupportedMint`; lỗi account đã tồn tại hoặc sai seeds của Anchor.

### 4.3. `add_support(authority: Pubkey, quota_per_period: u64)`

**Signer:** owner; owner trả rent.

**Accounts:** `owner W/S`, `shop R`, `permission W/init`, `system_program R`.

**Kiểm tra:**

- `owner == shop.owner`.
- Permission PDA suy ra từ đúng shop và `authority`.
- Permission chưa tồn tại.
- Clock hợp lệ.

**Thay đổi:** tạo quyền với `active=true`, quota được cấp, kỳ hiện tại, `spent_in_period=0`, `revision=1`.

**Event:** `SupportAdded(shop, permission, authority, quota_per_period, period_index, revision)`.

**Lỗi:** `WrongAuthority`, `ClockRegression`; lỗi permission đã tồn tại/sai PDA.

Owner có thể cấp quyền cho chính mình khi cần hoàn đơn. Quyền này vẫn chịu cùng luật payer, tổng hoàn, thời hạn và quota.

### 4.4. `set_support(active: bool, quota_per_period: u64, expected_revision: u64)`

**Signer:** owner.

**Accounts:** `owner R/S`, `shop R`, `permission W`.

**Kiểm tra:**

- Đúng owner, shop và permission.
- `expected_revision == permission.revision`.
- Clock không lùi sang kỳ trước dữ liệu đang lưu.
- Revision tăng được mà không overflow.

**Thay đổi:**

1. Nếu đã sang ngày UTC mới, cập nhật kỳ và đặt số đã dùng về `0`.
2. Cập nhật `active`, quota.
3. Tăng revision.
4. Trong cùng kỳ, giữ nguyên số đã dùng.

**Event:** `SupportUpdated(shop, permission, authority, active, quota_per_period, period_index, spent_in_period, revision)`.

**Lỗi:** `WrongAuthority`, `WrongShop`, `StalePermission`, `ClockRegression`, `ArithmeticOverflow`.

Không sửa `authority` của permission. Đổi nhân viên bằng revoke khóa cũ và thêm khóa mới.

### 4.5. `pay_order(expected_order_id: u64, amount: u64)`

**Signer:** payer; payer trả rent `Order` và vault.

**Accounts:** `payer W/S`, `shop W`, `order W/init`, `vault W/init`, `payer_token W`, `mint R`, `token_program R`, `system_program R`.

**Kiểm tra:**

- `amount > 0`.
- `expected_order_id == shop.next_order_id`.
- Order/vault đúng seeds, chưa initialized.
- `payer_token.mint == shop.mint`.
- Token authority của `payer_token` bằng payer; payer thực sự ký.
- Source khác vault.
- Clock hợp lệ; tính deadline và ID kế tiếp không overflow.

**Thay đổi:**

1. Tạo Order và vault; vault authority là Order PDA.
2. CPI chuyển `amount` vào vault.
3. Reload vault, xác nhận số token nhận đúng `amount`.
4. Lưu payer, số đã trả, thời điểm và deadline; các tổng hoàn/settle bằng `0`.
5. Tăng `shop.next_order_id`.

**Event:** `OrderPaid(shop, order, order_id, payer, amount_paid, paid_at, refund_deadline)`.

**Lỗi:** `InvalidAmount`, `StaleOrderId`, `WrongPayerTokenAccount`, `WrongMint`, `InvalidVault`, `ArithmeticOverflow`; lỗi số dư/chuyển token từ Token Program.

Đơn chỉ được xem là đã trả sau khi transaction thành công. Backend giao hàng sau này phải đối chiếu số tiền on-chain với giá hóa đơn.

### 4.6. `refund(amount: u64, expected_refunded: u64, expected_permission_revision: u64)`

**Signer:** support.

**Accounts:** `support R/S`, `shop R`, `permission W`, `order W`, `vault W`, `payer_token W`, `mint R`, `token_program R`.

**Kiểm tra:**

- Permission thuộc shop, authority bằng support signer và `active=true`.
- Revision khớp `expected_permission_revision`.
- Order thuộc shop, chưa settled.
- `now < order.refund_deadline`.
- `amount > 0`.
- Token nhận đúng mint và token authority bằng **`order.payer`**.
- Destination khác vault.
- `expected_refunded == order.amount_refunded`.
- `amount <= amount_paid - amount_refunded`.
- Sau chuẩn hóa kỳ, `effective_spent + amount <= quota_per_period`.
- Vault còn đủ toàn bộ nghĩa vụ chưa hoàn của đơn, không chỉ đủ lần refund này.

**Thay đổi:** tăng tổng đã hoàn và số quota đã dùng; CPI chuyển đúng `amount` với Order PDA ký. Tất cả nằm trong một transaction; CPI thất bại thì các cập nhật state rollback.

**Event:** `Refunded(shop, order, order_id, payer, support, amount, total_refunded, period_index, spent_in_period, remaining_quota, permission_revision)`.

**Lỗi:** `PermissionRevoked`, `StalePermission`, `AlreadySettled`, `RefundWindowClosed`, `InvalidAmount`, `WrongRefundDestination`, `StaleRefundState`, `OrderLimitExceeded`, `QuotaExceeded`, `VaultBalanceMismatch`, `ClockRegression`, `ArithmeticOverflow`.

`expected_refunded` là cơ chế **compare-and-set**: chỉ thực hiện nếu trạng thái vẫn như lúc chuẩn bị yêu cầu. Hai lần gửi cùng ý định, kể cả đổi blockhash, không được cùng thành công.

SDK giữ nguyên `expected_refunded` cho một ý định retry; chỉ lấy giá trị mới khi người dùng chủ động tạo lần hoàn tiếp theo.

### 4.7. `settle()`

**Signer:** không có authority signer trong instruction; fee payer bất kỳ ký transaction.

**Accounts:** `shop R`, `order W`, `vault W`, `merchant_token W`, `mint R`, `token_program R`.

**Kiểm tra:**

- Đúng liên kết shop/order/vault và mint.
- `now >= refund_deadline`.
- Chưa settled.
- Token authority của destination bằng `shop.owner`; destination khác vault.
- Vault balance ≥ phần tiền đơn còn lại.

**Thay đổi:**

```text
principal = amount_paid - amount_refunded
surplus   = vault_balance - principal
```

Chuyển toàn bộ vault balance cho merchant; lưu `settled_amount=principal`, `settled=true`.

**Event:** `OrderSettled(shop, order, order_id, principal, surplus, total_transferred, merchant)`.

**Lỗi:** `RefundWindowOpen`, `AlreadySettled`, `WrongMerchantDestination`, `VaultBalanceMismatch`, `ArithmeticOverflow`.

Cho phép bất kỳ ai gọi vì nơi nhận đã cố định bằng kiểm tra on-chain. Owner không cần online đúng lúc hết hạn.

### 4.8. `close_order()`

**Signer:** fee payer bất kỳ; không cần chữ ký owner hoặc payer.

**Accounts:** `shop R`, `order W/close`, `vault W/close`, `rent_recipient W`, `merchant_token W`, `mint R`, `token_program R`.

`rent_recipient` được pin bằng `address == order.payer`. Account này chỉ nhận lamports, không được dùng như nguồn dữ liệu tin cậy hay nguồn tiền.

**Kiểm tra:**

- `order.settled == true`.
- `now >= refund_deadline`.
- `amount_paid == amount_refunded + settled_amount`.
- `rent_recipient == order.payer`.
- Destination token thuộc merchant; vault đúng authority và mint.

**Thay đổi:**

1. Nếu có token gửi thêm vào vault sau settlement, chuyển phần đó cho merchant.
2. Reload, xác nhận vault hết token.
3. CPI `close_account` của Token Program, trả lamports vault về payer.
4. Anchor đóng `Order`, trả lamports Order về cùng payer.

**Event:** `OrderClosed(shop, order, order_id, payer, amount_paid, amount_refunded, settled_amount, dust_swept, order_lamports, vault_lamports)`.

**Lỗi:** `OrderNotSettled`, `RefundWindowOpen`, `WrongAuthority` cho nơi nhận rent sai, `WrongMerchantDestination`, `VaultBalanceMismatch`; lỗi đóng token account.

`settle` và `close_order` có thể nằm trong cùng transaction sau deadline.

**Token gửi ngoài luồng:** ai cũng có thể gửi token trực tiếp vào vault đang tồn tại. Số này không tăng `amount_paid` hoặc quota. Nó được xem là khoản gửi thêm, chuyển merchant khi settle/cleanup. Nhờ đó một khoản token nhỏ gửi phá không thể làm vault vĩnh viễn không đóng được.

### 4.9. Lỗi và thông báo giao diện

Tên lỗi là hợp đồng giữa program và SDK. Số code cụ thể lấy từ IDL được sinh khi build; CI kiểm mọi custom error đều có thông báo. Giữ một enum lỗi, chỉ bổ sung cuối danh sách sau khi chốt ABI — giao diện nhị phân của program.

| Error | Thông báo dễ hiểu |
|---|---|
| `InvalidAmount` | Số tiền phải lớn hơn 0 và đúng số chữ số thập phân. |
| `InvalidRefundWindow` | Thời gian hoàn phải từ 60 giây đến 7 ngày. |
| `UnsupportedTokenProgram` | Bản demo chỉ nhận SPL Token classic. |
| `UnsupportedMint` | Mint này không đáp ứng cấu hình token của bản demo. |
| `WrongMint` | Token không khớp token đã chốt cho shop. |
| `WrongShop` | Đơn hoặc quyền support thuộc shop khác. |
| `WrongAuthority` | Ví này không có quyền thực hiện thao tác. |
| `WrongPayerTokenAccount` | Tài khoản thanh toán không thuộc ví đang trả. |
| `WrongRefundDestination` | Chỉ được hoàn về token account thuộc ví đã thanh toán. |
| `WrongMerchantDestination` | Phần settle phải chuyển vào token account của chủ shop. |
| `InvalidVault` | Vault không khớp đơn hoặc cấu hình bảo vệ tiền. |
| `StaleOrderId` | Số đơn đã thay đổi; cần kiểm tra kết quả trước khi tạo đơn khác. |
| `RefundWindowClosed` | Đơn đã hết thời gian được hoàn. |
| `RefundWindowOpen` | Tiền vẫn đang trong thời gian bảo vệ hoàn. |
| `PermissionRevoked` | Chủ shop đã thu hồi quyền này. |
| `StalePermission` | Quyền vừa thay đổi; tải lại trước khi ký lại. |
| `StaleRefundState` | Đơn đã có lần hoàn khác; yêu cầu cũ không được thực hiện lại. |
| `OrderLimitExceeded` | Số hoàn vượt phần còn lại của đơn. |
| `QuotaExceeded` | Số hoàn vượt hạn mức còn lại trong ngày UTC. |
| `AlreadySettled` | Đơn đã được settle. |
| `OrderNotSettled` | Cần settle trước khi đóng đơn và thu rent. |
| `ArithmeticOverflow` | Giá trị vượt phạm vi xử lý an toàn. |
| `VaultBalanceMismatch` | Số dư vault không khớp nghĩa vụ của đơn; thao tác đã dừng. |
| `ClockRegression` | Thời gian on-chain không phù hợp trạng thái đã lưu; thử lại sau. |
| `UnsupportedAccountVersion` | Client chưa hỗ trợ phiên bản account này. |

Lỗi Anchor về seeds, discriminator, program owner và account chưa tạo cũng được map theo tên/mã thư viện. Lỗi Token Program phân biệt thiếu token, account bị freeze và account chưa tồn tại. Lỗi RPC/timeout hiển thị riêng, không diễn giải thành “không có quyền”.

## 5. Invariants và threat model

### 5.1. Các bất biến

1. `Order.payer`, shop, mint, số đã trả và deadline không đổi sau thanh toán.
2. `0 <= amount_refunded <= amount_paid`.
3. Trước settlement: `vault_balance >= amount_paid - amount_refunded`.
4. Mỗi refund thành công đồng thời chuyển token, tăng tổng hoàn và tiêu quota.
5. Refund chỉ đi vào token account có authority bằng payer của đơn.
6. Trong cửa sổ hoàn, không có instruction chuyển tiền đơn cho merchant.
7. Sau settlement: `amount_paid == amount_refunded + settled_amount`.
8. Quota chỉ reset khi sang ngày UTC mới; thao tác sửa quyền cùng kỳ không reset số đã dùng.
9. Mỗi refund được chấp nhận phải nằm trong quota có hiệu lực tại lúc xử lý.
10. `revision` và `next_order_id` chỉ tăng, không wrap.
11. Đóng đơn chỉ xảy ra sau deadline/settlement; rent trả về payer.
12. ID đơn đã dùng không được tái sử dụng sau khi đóng account.

Không viết bất biến `spent_in_period <= quota_per_period` cho mọi trạng thái: owner được hạ hạn mức xuống dưới số đã dùng. Khi đó phần còn lại bằng `0`.

### 5.2. Tấn công và cơ chế chặn

| Tấn công | Cơ chế chặn |
|---|---|
| Đổi ví nhận refund sang ví support/owner | Kiểm token authority của destination bằng payer bất biến của đơn |
| Truyền token account cùng mint nhưng không thuộc payer | Kiểm field token authority, không chỉ kiểm mint |
| Account giả có dữ liệu giống `Order` | Kiểm program owner, discriminator, version và PDA |
| Dùng Order/Permission/vault của shop khác | Seeds và các quan hệ `shop` phải đồng thời khớp |
| Giả owner hoặc support | `Signer` và so sánh khóa on-chain |
| Support tự tăng quota/bật lại quyền | Chỉ `shop.owner` được ký `set_support` |
| Mint giả có cùng tên hoặc decimals | Kiểm địa chỉ mint bằng `shop.mint`; frontend pin deployment manifest |
| Đổi Token Program sang program độc hại | Allowlist classic ID; kiểm program owner của mint/token account |
| Truyền Token-2022 có transfer fee/hook | MVP từ chối Token-2022 |
| Refund nhiều lần vượt số đã trả | Tổng hoàn lưu on-chain; cộng có kiểm tra; `Order W` buộc xử lý tuần tự |
| Gửi lại refund cũ bằng transaction mới | `expected_refunded` không còn khớp |
| Chia refund qua nhiều đơn để vượt quota | Cùng ghi `SupportPermission`; quota kiểm trên state mới nhất |
| Overflow/underflow tiền, ID hoặc thời gian | Số nguyên và phép toán `checked_*`; transaction fail trước khi commit |
| Source và destination là cùng vault | Kiểm khác địa chỉ; đồng thời kiểm authority destination |
| Revoke rồi bật lại để xóa quota | Giữ `spent_in_period`; tăng revision |
| Tái dùng refund đã ký trước khi quyền được sửa | Revision cũ bị từ chối, kể cả quyền đã bật lại |
| Settle sớm, kể cả owner ký | Program bắt buộc `now >= refund_deadline`; không có owner bypass |
| Đóng đơn đã hoàn hết nhưng chưa hết hạn | `close_order` vẫn bắt buộc hết hạn và đã settled |
| Đổi nơi nhận rent | Pin `rent_recipient == order.payer` |
| Gửi token nhỏ vào vault để chặn đóng | Sweep phần gửi thêm đến merchant khi đã đủ điều kiện đóng |
| Gửi SOL trước vào địa chỉ PDA để phá init | Kiểm hành vi init của bản Anchor đã pin; test prefunding bắt buộc |
| Đóng Order rồi khởi tạo lại cùng địa chỉ | Shop được giữ lâu dài; ID cũ không thể bằng `next_order_id` |
| Đóng quyền rồi tạo lại để reset quota | Không có instruction đóng permission |
| Đóng Shop để reset counter | Không có instruction đóng Shop |
| CPI thất bại sau cập nhật quota | Transaction rollback cả state và token movement |
| Client hiển thị thành công dù transaction lỗi | Chỉ xác nhận thành công sau status và đọc lại account; event trong transaction lỗi không được ghi nhận |

### 5.3. Race giữa revoke và refund

`Race` là hai giao dịch cạnh tranh thứ tự xử lý.

- Refund xử lý **trước** revoke có thể hợp lệ.
- Revoke commit trước thì refund xử lý **sau** phải thấy `active=false`.
- Refund đã ký hoặc đã nằm trong hàng đợi chưa được bảo đảm quyền thực hiện.
- Cả hai cùng truy cập permission có ghi nên runtime không cho cùng dùng một trạng thái cũ.

“Hiệu lực ngay giao dịch kế tiếp” được hiểu theo **thứ tự xử lý state on-chain**, không theo thời điểm nhấn nút trên hai máy.

UI chờ revoke được xác nhận rồi mới mời thử lại. Để bằng chứng bền hơn, receipt cập nhật trạng thái `finalized`, tức giao dịch đã đạt mức hoàn tất cao hơn `confirmed`.

Revoke là transaction riêng. Nếu gộp revoke với một refund cố tình sai trong cùng transaction, cả revoke cũng rollback.

### 5.4. Giới hạn bảo vệ

- **Không chống support thông đồng với khách.** Khách có thể nhận refund rồi chuyển tiền lại cho support.
- Không tự xác định khách có xứng đáng được hoàn hay hàng đã được giao.
- Không bảo đảm shop sẽ chấp nhận yêu cầu hoàn; chỉ bảo vệ các luật được mô tả.
- Quota gắn với public key được owner cấp, không xác minh một người sở hữu bao nhiêu khóa.
- Payer là khóa đã ký `pay_order`; không đại diện chắc chắn cho danh tính/email của người mua hoặc người dùng ví lưu ký.
- Sau khi nhận refund, payer có quyền chuyển hoặc cấp delegate cho token của mình.
- Mint có freeze authority có thể tạo rủi ro từ tổ chức phát hành. Mint demo bỏ quyền freeze.
- Lộ khóa owner cho phép kẻ giữ khóa thay đổi quyền support; vẫn không tạo được đường settle sớm trong bytecode này.

**Upgrade authority:** khóa có quyền nâng cấp program có thể thay luật. Trong giai đoạn build, giữ quyền nâng cấp bằng khóa devnet riêng, tách merchant và quỹ demo. Bản release dùng cho video/live verification dự kiến **bỏ upgrade authority sau khi kiểm xong**. Nếu chưa bỏ, README phải ghi rõ bảo đảm phụ thuộc bytecode hiện tại và người giữ khóa nâng cấp.

## 6. Chiến lược test

### 6.1. Chọn framework

| Lựa chọn | Phù hợp | Đánh đổi |
|---|---|---|
| **Rust LiteSVM** | Chạy nhiều transaction có state, CPI, giả lập thời gian, test sequence | Thêm Rust trong test; phải chốt graph dependency tương thích |
| Mollusk | Test instruction rất nhanh, kiểm account/CU chi tiết | Phải cung cấp và nối account state tường minh; nhiều việc hơn cho luồng nhiều bước |
| `anchor test` + validator | RPC và vòng đời mạng gần app thật | Khởi động nặng hơn; test deadline chậm hơn; Anchor 1.x mặc định dùng Surfpool nếu không chọn khác |

**Chọn Rust LiteSVM `=0.8.2` làm framework chính.** Bản này dùng họ Agave/Solana `3.0` và khai báo Rust tối thiểu `1.86.0`; đây là ứng viên phù hợp với toolchain Anchor 1.0.x, cần chứng minh bằng compile/load `.so` trong module đầu tiên. Không chọn LiteSVM mới nhất chỉ vì số phiên bản cao hơn. [Nguồn phiên bản và dependency](https://raw.githubusercontent.com/LiteSVM/litesvm/v0.8.2/Cargo.toml).

LiteSVM nạp program đã biên dịch và cho đặt `Clock` trực tiếp, nên kiểm deadline không cần chờ thật. [Nguồn API bản 0.8.2](https://raw.githubusercontent.com/LiteSVM/litesvm/v0.8.2/crates/litesvm/src/lib.rs). Mollusk yêu cầu danh sách account tường minh như mô tả trong [tài liệu Anchor](https://www.anchor-lang.com/docs/testing/mollusk).

Cách chạy:

- Build Anchor thành `.so`.
- Test thực thi `.so`, không thay handler bằng hàm Rust chạy trực tiếp.
- Dùng instruction/accounts được Anchor sinh để giảm lỗi encode thủ công.
- Giữ kiểm tra chữ ký bật.
- Token/System/ATA programs dùng bản bundled hoặc artifact đã đóng trong test image; không clone từ RPC khi test.
- Đặt lại môi trường giữa các test để không phụ thuộc thứ tự chạy.

### 6.2. Danh sách test bắt buộc

| Nhóm | Trường hợp |
|---|---|
| Khởi tạo | Đúng sizes/seeds/bump; owner/mint/window lưu đúng; tạo trùng thất bại; window ngoài biên; decimals/native mint sai |
| Quyền | Đúng owner thêm/sửa/revoke; người khác bị chặn; permission shop khác; revision cũ; bật lại không reset quota cùng kỳ |
| Quota | Hoàn đúng bằng quota; vượt 1 đơn vị; nhiều đơn dùng chung quota; quota 0; hạ quota thấp hơn đã dùng |
| Ranh giới kỳ | Ngay trước/sau 00:00 UTC; qua nhiều ngày; không cộng dồn quota chưa dùng; thời gian lùi bị xử lý an toàn |
| Thanh toán | Chuyển đúng số token; payer cố định; ID tăng; ID cũ/sai; amount 0; thiếu token; payer token account sai authority/mint |
| Hoàn | Hoàn một phần, nhiều phần, hoàn toàn bộ; vượt phần còn lại; amount 0; wrong payer destination |
| Replay | Gửi lại transaction; gửi cùng refund intent bằng blockhash mới; hai refund cùng `expected_refunded` |
| Thời hạn | Refund tại `deadline-1` thành công; refund tại `deadline` thất bại; settle tại `deadline` thành công |
| Revoke/race | Cả hai thứ tự refund→revoke và revoke→refund; refund cũ sau re-enable; edit quota cạnh tranh refund |
| Cạnh tranh quota | Hai đơn khác nhau, tổng refund vượt quota: chỉ phần hợp lệ được chấp nhận theo từng thứ tự |
| Account giả | Sai program owner/discriminator/version; PDA khác shop; vault/authority sai; account alias |
| Token/CPI | Mint giả; Token Program giả; System Program giả; Token-2022 bị chặn; CPI lỗi không tiêu quota |
| Settle | Owner và người ngoài đều không settle sớm; người ngoài settle đúng hạn vào đúng owner; settle lần hai bị chặn |
| Close | Chưa settle/chưa hết hạn bị chặn; sai nơi nhận rent bị chặn; trả đúng lamports của hai account |
| Gửi ngoài luồng | Token gửi thêm trước/sau settle không tăng paid/refund allowance; sweep rồi đóng được |
| Tái khởi tạo | Đóng Order rồi dùng lại ID/PDA thất bại; gửi lamports vào địa chỉ đã đóng không làm ID dùng lại được |
| Prefunding | PDA nhận SOL trước init vẫn không bị chiếm hoặc làm sai ledger; xử lý đúng theo bản Anchor pin |
| Số lớn | Gần biên `u64`/`i64` cho tiền, quota, ID, revision, deadline; không wrap |
| ATA lifecycle | Payer/merchant đóng ATA: lỗi rõ khi thiếu account; tạo lại rồi thực hiện được; token account khác đúng authority vẫn hợp lệ |

Mỗi test tấn công phải khẳng định:

1. Lỗi đến từ kiểm tra dự kiến, không phải vì transaction hết blockhash hoặc thiếu phí.
2. Token balance và state nghiệp vụ không đổi khi thất bại.
3. Ngoại lệ phí SOL được hạch toán riêng.

### 6.3. Kiểm bảo toàn tiền

Với mỗi đơn:

```text
P = amount_paid
R = tổng refund thành công
S = principal đã settle
V = token còn trong vault
D = token gửi thêm ngoài pay_order
X = phần token gửi thêm đã sweep cho merchant

P + D = R + S + X + V
```

Không có khoản gửi thêm thì:

```text
P = R + S + V
```

So sánh cả:

- Counter trong `Order`.
- Số token thực tế tăng/giảm ở payer, merchant và vault.
- Trạng thái quỹ/actor ngoài luồng nếu test có donation.

Model tính tổng bằng `u128` để phép kiểm không tự overflow. SOL rent và transaction fee có sổ kiểm riêng; không cộng SOL với token.

### 6.4. Property test

Thêm test chuỗi hành động có seed tái hiện được:

- `pay`, `refund`, `set_support`, `revoke`, chuyển kỳ, `settle`, `close`, gửi thêm token.
- CI chạy ít nhất **100 seed × 100 hành động**.
- Sau mỗi bước, đối chiếu model độc lập và các bất biến.
- Khi lỗi, in seed và chuỗi hành động để tái hiện.

Đây là kiểm tra chuỗi trạng thái sinh ngẫu nhiên, chưa được gọi là coverage-guided fuzzing. Framework fuzz chuyên dụng có thể bổ sung sau hackathon.

### 6.5. Offline và smoke devnet

**Offline:** sau bootstrap, test chạy Docker với network tắt. Image phải chứa toolchain, platform-tools, dependency cache và token programs cần thiết. Cold setup vẫn cần tải image/dependency; chuẩn bị archive để `docker load` khi cần.

**Devnet:** một smoke suite ngắn xác minh deploy, CPI, SDK, revoke, transaction lỗi có signature và Explorer. Chạy bằng các ví đã nạp trước; không gọi airdrop mỗi test. Smoke này kiểm phần tích hợp mạng mà LiteSVM không đại diện đầy đủ.

## 7. Client và SDK

### 7.1. Anchor client từ IDL

**IDL — Interface Definition Language** là file JSON mô tả instruction, account, kiểu dữ liệu, event và error của program. `anchor build` sinh IDL và kiểu TypeScript.

Chọn:

- `@anchor-lang/core = 1.0.2`.
- `@solana/web3.js = 1.99.0`, thuộc nhánh legacy v1.
- `@solana/spl-token = 0.4.15`.
- `Program<RefundDesk>` dùng IDL và type sinh từ build.
- Một package TS dùng chung bọc thao tác nghiệp vụ.

Anchor 1.0 đã đổi tên package từ `@coral-xyz/anchor` sang `@anchor-lang/core`. Package `1.0.2` vẫn phụ thuộc web3.js v1. [Nguồn package đúng tag](https://raw.githubusercontent.com/solana-foundation/anchor/v1.0.2/ts/packages/anchor/package.json).

| Phương án | Quyết định |
|---|---|
| **Anchor IDL + typed Anchor client** | Chọn: ít bước chuyển đổi, dùng cùng type/error/event với program |
| Codama + generated client | Hợp khi dùng Kit hoặc cần client độc lập hơn; thêm pipeline chuyển IDL và renderer nên để sau |
| Viết encode instruction thủ công | Không cần thiết cho MVP |

Codama có bộ chuyển Anchor IDL chính thức. [Nguồn](https://raw.githubusercontent.com/codama-idl/codama/1.x/packages/nodes-from-anchor/README.md).

Solana hiện khuyến nghị **Kit**; web3.js v1 là nhánh bảo trì. Chọn legacy ở đây có chủ đích để giữ tương thích với Anchor client `1.0.2`, và cô lập nó trong SDK. Không cài `@solana/web3.js` không kèm version vì hiện có dòng v3. [Nguồn Solana SDK](https://solana.com/developers/docs/clients/official/javascript), [giới hạn tương thích Anchor client](https://www.anchor-lang.com/docs/clients/typescript).

### 7.2. Package `@refund-desk/sdk`

| Thành phần | Trách nhiệm |
|---|---|
| `generated/` | IDL JSON và TypeScript type từ build; không sửa tay |
| `addresses.ts` | Derive Shop, Permission, Order, vault, ATA |
| `amounts.ts` | Parse chuỗi tiền ↔ đơn vị nguyên; giới hạn 6 decimals |
| `instructions.ts` | Tạo instruction, truyền accounts tường minh |
| `reads.ts` | Fetch/decode shop, quyền, đơn và balance |
| `transactions.ts` | Chọn signer/fee payer, blockhash, gửi, xác nhận và retry |
| `errors.ts` | Map IDL/Anchor/Token/RPC error sang thông báo |
| `events.ts` | Decode event, chỉ nhận transaction thành công |
| `deployments.ts` | Program ID, mint, cluster và manifest phiên bản |

Quy tắc:

- Public API tiền dùng `bigint`; đổi sang `BN` của Anchor tại ranh giới gọi.
- Không dùng floating point cho tiền hoặc `.toNumber()` cho `u64`.
- Frontend, seed script và smoke script dùng cùng SDK.
- Build instruction tách khỏi ký/gửi; tránh đổi global provider khi chuyển ba vai trong Judge mode.
- ATA cần tạo được thêm bằng instruction idempotent trước instruction nghiệp vụ trong cùng transaction. “Idempotent” nghĩa là gọi lại không tạo hiệu ứng trùng.
- Retry giữ nguyên ý định, expected state và signature/bytes khi còn hợp lệ.
- Thanh toán timeout phải kiểm signature và Order trước; không tự đổi ID để trả thêm lần nữa.

SDK chỉ gửi transaction format **legacy hoặc v0** trong MVP. Phiên bản package web3.js v1 và transaction format v1 là hai khái niệm khác nhau; không mở rộng sang transaction v1 trong phạm vi này.

### 7.3. Đọc dữ liệu và lịch sử

MVP chưa cần indexer — dịch vụ lập chỉ mục lịch sử blockchain.

- Lấy account theo shop bằng filter đã kiểm thử từ layout.
- Hiển thị state on-chain là nguồn hiện tại.
- Lưu public session IDs và signature ở trình duyệt để mở lại receipt.
- Đơn đã đóng không còn data account; lịch sử lấy từ event/transaction thành công.
- Không hứa lịch sử lưu trữ vô hạn trên RPC công cộng. Tích hợp production cần nơi lưu receipt/indexer riêng.

CI build lại IDL/type, so sánh với bản commit và kiểm toàn bộ SDK typecheck.

## 8. Frontend và Judge mode

### 8.1. Stack và hosting

Chọn **React SPA + TypeScript + Vite**. SPA là frontend chạy trong trình duyệt sau khi tải các file tĩnh; không cần server render cho sản phẩm này.

- React/React DOM `19.3.0`.
- TypeScript `5.9.3`.
- Vite `8.3.5`.
- CSS đơn giản; tránh thêm UI framework lớn.
- Wallet Adapter cho ví thông thường, qua Wallet Standard.
- Một abstraction ký giao dịch dùng được với wallet adapter và keypair tạm.

Wallet Standard là chuẩn để ứng dụng khám phá và làm việc với ví, giảm phụ thuộc cách tích hợp riêng từng hãng.

**Đề xuất hosting:** Vercel cho frontend tĩnh và Node.js function cấp tiền demo. Quỹ demo cần một API giữ khóa ở server; frontend vẫn là static assets, không có SSR.

| Hosting | Nhận xét |
|---|---|
| **Vercel** | Chọn đề xuất: cùng origin cho static app và API demo; deploy artifact đã build trong Docker |
| Render | Có thể dùng; API và static hosting cần cấu hình thêm tùy cách triển khai |
| GitHub Pages | Phù hợp static app; vẫn cần API cấp tiền ở nơi khác |

Deploy bằng output đã build: `vercel build` và `vercel deploy --prebuilt` đều chạy trong Docker. [Nguồn Vercel prebuilt deployment](https://vercel.com/docs/cli/deploying-from-cli).

Phiên bản frontend và wallet được ghi nguồn ở mục 10.

### 8.2. Các màn hình

| Màn | Nội dung và thao tác |
|---|---|
| **Checkout** | Shop, mint, số tiền, thời gian hoàn, phí/rent dự kiến; trả tiền; receipt và số đã hoàn |
| **Support desk** | Ví support, trạng thái quyền, quota còn lại, thời điểm reset UTC; danh sách đơn còn hạn; nhập số hoàn |
| **Owner console** | Thêm/sửa/revoke support; số đã dùng cùng kỳ; tiền đang khóa; đơn đủ điều kiện settle; cleanup rent |
| **Judge guide** | Một luồng 60 giây, chuyển ba vai, thử hành động hợp lệ và bị chặn; giải thích dấu hiệu on-chain |

Mỗi đơn hiển thị:

- `paid`, `refunded`, phần chưa hoàn.
- Deadline dạng ngày giờ và bộ đếm ước tính.
- Payer/merchant/mint/program có link Explorer.
- Quota và revision dùng khi chuẩn bị refund.
- Trạng thái `pending`, `confirmed`, `finalized` hoặc `failed`.

Countdown trình duyệt chỉ để hỗ trợ; `Clock` on-chain quyết định thời hạn.

### 8.3. So sánh cách cho giám khảo thử không cần ví/SOL

| Phương án | Trải nghiệm | Rủi ro và quyết định |
|---|---|---|
| Cài ví + tự xin faucet | Gần người dùng thật | Nhiều bước, lệ thuộc airdrop; giữ làm chế độ ví thông thường |
| Đưa private key ví nạp sẵn trong frontend/URL | Bắt đầu nhanh | Ai cũng có thể lấy tiền và phá phiên người khác; không chọn |
| Ví embedded có tài khoản đăng nhập | Có thể thuận tiện | Thêm nhà cung cấp, cấu hình và phụ thuộc đăng nhập; để sau |
| **Khóa tạm trong browser + API cấp tiền devnet** | Một nút bắt đầu; ký giao dịch thật | Phải vận hành quỹ/API và hạn chế abuse; chọn |
| Mô phỏng hoàn toàn offline | Dễ chạy | Dùng cho luyện tập/debug; không được trình bày như live devnet |

### 8.4. Thiết kế Judge mode được chọn

1. Browser tạo ba keypair tạm: `owner`, `support`, `payer`.
2. Khóa chỉ nằm trong bộ nhớ; không gửi server, không ghi URL/localStorage.
3. API cấp challenge; ba khóa ký chứng minh quyền sở hữu. Payload gắn với domain, session, devnet, mint và program.
4. API gửi một lượng nhỏ SOL cho ba ví và `100 DemoUSD` cho payer từ quỹ chuẩn bị sẵn.
5. Owner ký tạo shop cửa sổ `90` giây và cấp quota `30`; có thể gộp hai instruction trong một transaction.
6. Giám khảo trả `100`, thử đổi nơi nhận, hoàn `20`, thử vượt quota, revoke rồi thử lại.
7. Mọi thay đổi tiền/quyền chạy qua cùng program dùng ở chế độ ví thật.

Ba vai cùng nằm trong một browser để demo nhanh, nhưng là ba khóa ký khác nhau. Cách này không chứng minh cách ly bảo mật giữa ba người thật.

Reload làm mất khóa tạm; phiên cũ vẫn xem được bằng public IDs/Explorer. UI báo điều này trước khi bắt đầu và chỉ dùng devnet. Bản production dùng ví người dùng tự quản.

### 8.5. API cấp tiền devnet

API chỉ giữ khóa của **quỹ cấp tiền**, không giữ khóa owner/support/payer, deployer hoặc upgrade authority.

Chức năng giới hạn:

- Chỉ devnet và mint đã pin.
- Tự dựng transaction cấp tiền từ mẫu cố định; không ký transaction tùy ý do client gửi.
- Mỗi session có một lần cấp; retry dùng cùng signed transaction.
- Lưu session, budget và idempotency trong **Upstash Redis qua REST**; không dùng biến trong RAM serverless để chống cấp trùng. [Nguồn REST API](https://upstash.com/docs/redis/features/restapi).
- Lưu signed bytes/signature trước broadcast. Trạng thái chưa rõ thì giữ `pending`, không tự tạo một khoản cấp thứ hai.
- Rate limit theo session/IP, hạn mức tổng và công tắc dừng API.
- Các thao tác giữ ngân sách dùng lệnh atomic/transaction; pipeline Redis thông thường không đủ.
- Quỹ chỉ chứa số SOL/token chấp nhận dành cho demo; số dư quỹ là giới hạn thiệt hại cuối cùng.

**Ngân sách:** chốt từ `getMinimumBalanceForRentExemption`, phí giao dịch đo được và số phiên dự kiến. Có thể bắt đầu với trần dự kiến khoảng `0.03 devnet SOL/session`, rồi điều chỉnh bằng số đo, không hardcode đây là chi phí thật.

Chuẩn bị quỹ cho khoảng 50 phiên và quỹ deploy riêng trong ngày 25–26/11. Không gọi `requestAirdrop` ở mỗi lần bấm “Start”.

Rủi ro còn lại: người ngoài dùng hết pool, RPC/KV lỗi, XSS lấy khóa tạm của phiên. Giảm bằng pool nhỏ có giới hạn, trạng thái sức khỏe, bundle không tải script tùy ý và CSP — chính sách trình duyệt giới hạn nguồn script. Pool hết thì báo rõ; không chuyển sang mô phỏng mà vẫn ghi “devnet”.

### 8.6. Mục tiêu 60 giây

| Thời gian mục tiêu | Hành động |
|---|---|
| 0–15 giây | Start, cấp tiền, tạo shop/quyền |
| 15–25 giây | Payer thanh toán `100` |
| 25–35 giây | Support thử hoàn sai ví, thấy transaction thất bại |
| 35–45 giây | Hoàn đúng `20`; thấy balance và quota đổi |
| 45–60 giây | Owner revoke; support thử lại thất bại; mở Explorer |

Thử vượt quota là bước bổ sung nếu còn thời gian. Settlement có thể thử sau mốc 90 giây.

Đây là mục tiêu phải đo bằng các phiên mới trên deployment thật; không phải cam kết thời gian của devnet.

### 8.7. Bằng chứng transaction và lỗi

- Mọi transaction đã broadcast có link `https://explorer.solana.com/tx/<signature>?cluster=devnet`.
- Transaction đang chờ có thể chưa xuất hiện trong Explorer; UI ghi đúng trạng thái.
- Thao tác bình thường dùng preflight — mô phỏng trước khi gửi để phát hiện lỗi.
- Nút thử tấn công trong Judge mode có thể gửi transaction devnet đã biết sẽ sai với `skipPreflight=true`, để có bằng chứng lỗi trên chain.
- Chỉ mô phỏng thất bại thì không có transaction on-chain; UI ghi “simulation”, không tạo Explorer link giả.
- Receipt lỗi hiện thông báo ở mục 4, raw error/log có thể mở rộng, và balance/state không đổi.
- Không chỉ vô hiệu hóa nút sai trong frontend: giám khảo phải thấy program thực sự từ chối.

## 9. Blink/Actions

**Không đưa Blink vào đường demo bắt buộc.** Judge guide bằng web link đã đáp ứng khả năng thử mà không cần cài ví; luồng nhiều vai sẽ rõ hơn trên một trang.

Solana Actions là API trả metadata và nội dung để ví ký; Blink là giao diện/link hiển thị Action. Blink vẫn cần client hỗ trợ và cơ chế ký; không tự cung cấp ví hoặc SOL. [Nguồn đặc tả Solana](https://solana.com/docs/tools/actions).

Nếu còn **3–4 giờ sau khi toàn bộ lõi đã đạt**, làm một Action cho **Checkout**:

- `GET` trả shop, token, giá demo và thời gian khóa.
- `POST` nhận địa chỉ người trả, tạo transaction gọi `pay_order`.
- Có `OPTIONS`, CORS và `actions.json`.
- Transaction vẫn đi vào cùng program, cùng SDK và cùng ràng buộc.
- Thời gian, số tiền và mint phải hiển thị trước khi ký.
- Không cần mở thêm quyền server ký thanh toán/refund.

Không làm Blink cho grant/revoke/refund trong hackathon. Các luồng này cần thông tin quyền và trạng thái đơn rõ hơn.

Nếu thực hiện, đối chiếu **Actions spec v2.0** trong [type definitions chính thức](https://raw.githubusercontent.com/solana-developers/solana-actions/main/packages/actions-spec/index.d.ts). Không phụ thuộc việc link tự bung giao diện trên mạng xã hội để chứng minh demo.

## 10. Repo, Docker, version, CI và README

### 10.1. Cấu trúc repo dự kiến

```text
refund-desk/
├── ARCHITECTURE.md
├── README.md
├── LICENSE
├── Anchor.toml
├── Cargo.toml
├── Cargo.lock
├── package.json
├── package-lock.json
├── Makefile
├── compose.yaml
├── .env.example
├── .gitignore
├── docker/
│   ├── toolchain.Dockerfile
│   └── node.Dockerfile
├── programs/refund_desk/
│   ├── Cargo.toml
│   └── src/
│       ├── lib.rs
│       ├── constants.rs
│       ├── errors.rs
│       ├── events.rs
│       ├── state/
│       └── instructions/
├── tests/program/
│   ├── Cargo.toml
│   ├── src/
│   └── tests/
│       ├── permissions.rs
│       ├── payment.rs
│       ├── refund.rs
│       ├── settlement.rs
│       ├── attacks.rs
│       └── properties.rs
├── packages/sdk/
│   ├── src/generated/
│   ├── src/
│   └── tests/
├── apps/web/
│   ├── src/pages/
│   ├── src/components/
│   ├── src/judge/
│   └── public/
├── api/
│   ├── challenge.ts
│   ├── session.ts
│   └── lib/
├── scripts/
│   ├── keygen.ts
│   ├── seed-devnet.ts
│   ├── smoke-devnet.ts
│   ├── sync-idl.ts
│   ├── check-deployment.ts
│   └── check-toolchain.sh
├── deployments/devnet.json
├── docs/
│   ├── DEMO.md
│   ├── TEST_MATRIX.md
│   ├── BUILD_LOG.md
│   └── RELEASE.md
├── tools.lock.json
└── .github/workflows/ci.yml
```

Các đường dẫn và target trong tài liệu là kế hoạch; phiên thiết kế này chưa tạo chúng.

### 10.2. Phiên bản được chọn

| Thành phần | Phiên bản/quyết định | Nguồn |
|---|---|---|
| Anchor CLI, `anchor-lang`, `anchor-spl` | **`1.0.2`**, đồng bộ | [Release](https://www.anchor-lang.com/docs/updates/release-notes/1-0-2), [Cargo tag](https://raw.githubusercontent.com/solana-foundation/anchor/v1.0.2/Cargo.toml) |
| Toolchain image | `solanafoundation/anchor:v1.0.2`, `linux/amd64` | [Docker Hub](https://hub.docker.com/r/solanafoundation/anchor/tags) |
| Solana CLI trong image | `3.1.10` theo metadata image | [Image layers](https://hub.docker.com/layers/solanafoundation/anchor/v1.0.2/images/sha256-28fde4e63a063727c9520a925de4e9a3be29fcc717b5d759363c23ddea28f59d) |
| LiteSVM Rust | **`=0.8.2`** | [Cargo nguồn](https://raw.githubusercontent.com/LiteSVM/litesvm/v0.8.2/Cargo.toml) |
| Anchor TS client | **`1.0.2`**, `@anchor-lang/core` | [Package nguồn](https://raw.githubusercontent.com/solana-foundation/anchor/v1.0.2/ts/packages/anchor/package.json) |
| web3.js | **`1.99.0`**, nhánh v1 | [Package maintenance](https://raw.githubusercontent.com/solana-foundation/solana-web3.js/maintenance/v1.x/package.json) |
| SPL Token TS | **`0.4.15`** | [Published versions](https://www.npmjs.com/package/%40solana/spl-token?activeTab=versions) |
| Wallet Adapter React | **`0.15.40`** | [Package nguồn](https://raw.githubusercontent.com/anza-xyz/wallet-adapter/master/packages/core/react/package.json) |
| Wallet Adapter React UI | **`0.9.40`** | [Package nguồn](https://raw.githubusercontent.com/anza-xyz/wallet-adapter/master/packages/ui/react-ui/package.json) |
| Node build/test | `node:22-bookworm-slim`; Dockerfile hiện khai báo **`22.23.5`**; pin digest ở M0 | [Dockerfile chính thức](https://raw.githubusercontent.com/nodejs/docker-node/main/22/bookworm-slim/Dockerfile) |
| React và React DOM | **`19.3.0`** | [React tag](https://raw.githubusercontent.com/facebook/react/v19.3.0/packages/react/package.json) |
| TypeScript | **`5.9.3`** để giữ bộ compiler ổn định cùng SDK | [TypeScript tag](https://raw.githubusercontent.com/microsoft/TypeScript/v5.9.3/package.json) |
| Vite | **`8.3.5`**, tương thích Node 22 đang chọn | [Vite tag](https://raw.githubusercontent.com/vitejs/vite/v8.3.5/packages/vite/package.json) |
| Runtime API Vercel | **`22.x`**, patch do nền tảng cập nhật | [Vercel runtime](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) |

Đây là bộ phiên bản **chọn để kiểm tương thích**, không phải khẳng định tất cả là bản mới nhất. Tài liệu Anchor live hiện đã có dòng mới hơn. [Nguồn changelog](https://www.anchor-lang.com/docs/updates/changelog).

Anchor `1.0.2` cũng là mức đã vá lỗi kiểm tra `Program<System>` được công bố; vẫn giữ test truyền System Program giả. [Nguồn advisory](https://rustsec.org/advisories/RUSTSEC-2026-0144).

### 10.3. Pin và tái lập build

- Pin trực tiếp Rust bằng `=1.0.2`, `=0.8.2`; commit `Cargo.lock`.
- Kiểm cả các crate `anchor-*` bắc cầu. Pin top-level chưa đủ để bảo đảm toàn bộ resolve về cùng bản.
- Không ép mọi crate `solana-*` có cùng số phiên bản: chúng phát hành riêng. Kiểm các kiểu chia sẻ và graph thực sự compile được.
- Package TS dùng version chính xác, không `^`/`~`; commit lockfile và dùng `npm ci`.
- Pin image theo digest, GitHub Actions theo commit SHA, dependency công cụ phụ trong lockfile.
- `tools.lock.json` ghi image digest, `rustc -Vv`, Cargo, Anchor, Solana, platform-tools, Node và npm thực tế.
- Manifest devnet ghi program ID, mint, deployment transaction, commit, hash IDL, hash `.so` và tình trạng upgrade authority.
- Không tự điền digest hoặc kết quả kiểm chưa chạy.

Manifest digest amd64 đang được Docker Hub công bố cho image Anchor:

```text
sha256:28fde4e63a063727c9520a925de4e9a3be29fcc717b5d759363c23ddea28f59d
```

M0 xác minh lại digest khi pull và chốt nó trong cấu hình.

**Lưu ý API Anchor 1.0.2:** `CpiContext::new` nhận `program_id: Pubkey` cùng CPI accounts; không sao chép chữ ký API từ ví dụ Anchor cũ dùng `AccountInfo`. [Nguồn đúng tag](https://raw.githubusercontent.com/solana-foundation/anchor/v1.0.2/lang/src/context.rs).

### 10.4. Docker và máy Mac

Hai service chính:

- `toolchain`: image Anchor, `platform: linux/amd64`, dùng build/test Rust/deploy.
- `node`: image Node 22, dùng frontend, SDK, script và test TypeScript.

Image Anchor chứa Node 20 theo metadata, nên mọi việc frontend/TS chủ động chạy service Node 22.

Cache Cargo, platform-tools và `node_modules` được tách theo kiến trúc. Không chia sẻ `node_modules` amd64 với arm64.

**Dự phòng nếu giả lập chậm:** chạy cùng image/digest trên runner Linux amd64 của GitHub Actions hoặc máy Linux x86 có Docker. Repo được checkout ở runner; tải artifact/log về để tiếp tục frontend trên Mac.

Ngưỡng kiểm sớm: nếu warm build vẫn hơn 5 phút hoặc smoke test nhỏ hơn mục tiêu mà mất trên 60 giây, chuyển vòng build/test program sang amd64. Mục tiêu vòng lặp thường dùng dưới 2 phút phải được đo, không mặc định đạt.

### 10.5. Makefile và scripts

Make chỉ điều phối Docker trên host. Không yêu cầu cài Rust, Anchor hoặc Node trên macOS.

| Target | Công việc trong Docker |
|---|---|
| `make bootstrap` | Pull/build image, cài dependency đã khóa, chuẩn bị cache/platform-tools |
| `make doctor` | Kiểm version, kiến trúc, program ID và lockfile |
| `make build` | Build SBF và IDL bằng toolchain đã pin |
| `make test-program` | Cargo test chạy LiteSVM, locked/offline |
| `make test-property SEEDS=100 STEPS=100` | Test chuỗi trạng thái |
| `make sync-idl` | Đồng bộ IDL/type vào SDK |
| `make test-sdk` | Test địa chỉ, số tiền, instruction, error và retry intent |
| `make test-funder` | Test budget, idempotency, giới hạn API |
| `make check-web` | Typecheck và kiểm state chuyển vai/receipt |
| `make build-web` | Build frontend tĩnh |
| `make test` | Các kiểm tra bắt buộc offline |
| `make dev-web` | Chạy dev server trong container |
| `make keygen-devnet` | Tạo keypair deploy/test/quỹ trong Docker |
| `make deploy-devnet` | Deploy bằng CLI đã pin; không tự xin airdrop |
| `make seed-devnet` | Tạo mint/quỹ/fixture, ghi manifest public |
| `make smoke-devnet` | Kiểm luồng thật bằng ví đã nạp |
| `make package-web` | Tạo Vercel prebuilt output trong Docker |
| `make deploy-web` | Upload prebuilt output, không build lại trên hosting |
| `make export-offline` | Đóng gói image/cache cần cho build/test offline |

Wrapper build phải chuyển đúng `locked/offline` cho Cargo và được chứng minh bằng chạy network tắt. Lần đầu bootstrap được phép dùng mạng.

### 10.6. Key và cấu hình

Gitignore:

- `.secrets/`, keypair JSON, deploy key trong `target/deploy/`.
- `.env*` trừ `.env.example`.
- Dependency cache, `node_modules`, ledger, build output có secret.

Chỉ publish địa chỉ, transaction và hash artifact. Keypair deploy/test/quỹ sinh trong Docker; khóa Judge mode sinh trong browser là khóa phiên devnet riêng.

Frontend chỉ có cấu hình public. Khóa quỹ, Redis token và credential deploy nằm ở server/CI, không dùng biến frontend có thể bị đóng gói vào bundle.

### 10.7. CI GitHub Actions

PR chạy:

1. Kiểm lock/version.
2. Build `.so` và IDL trong Docker.
3. LiteSVM và property test.
4. Kiểm IDL/type không bị lệch.
5. SDK/API test, frontend typecheck/build.
6. Upload log, IDL và `.so` có hash.

Dependency bootstrap/pull có mạng; bước test nghiệp vụ chạy network tắt để chứng minh tính độc lập.

PR từ fork không nhận secret. Deployment devnet/frontend chạy workflow release riêng. Sau deployment phải kiểm program/IDL/mint/commit trong manifest trùng bundle đang host.

### 10.8. README và LICENSE

README cần có:

1. Một câu sản phẩm và một GIF/video ngắn.
2. URL live, nút Judge mode, program ID/mint và Explorer devnet.
3. Luật bảo vệ cùng giới hạn collusion/customer refund.
4. Hướng dẫn thử 60 giây.
5. Cách chạy bằng Docker.
6. Account model/instruction link tới tài liệu này.
7. Test matrix, CI và lệnh tái hiện.
8. Quy trình deploy/seed, quỹ demo và trạng thái upgrade authority.
9. **Bảng làm trước 27/11 và làm trong 27–29/11**, dựa trên commit/build log thật.
10. Founder-market fit: kinh nghiệm vận hành support giúp tác giả hiểu nhu cầu phân quyền, chưa thay thế phỏng vấn khách hàng.
11. Known limitations và hướng tiếp theo.

Chọn **MIT License** cho mã nguồn tự viết. Giữ notice/license của dependency và ghi đóng góp AI theo thể lệ nếu có yêu cầu.

## 11. Kế hoạch build cho Codex-builder

Một người điều phối, thực hiện tuần tự theo phụ thuộc. Mỗi module phải kèm test liên quan ngay khi triển khai; M6 là phần mở rộng kiểm chứng, không phải lúc bắt đầu kiểm bảo mật.

| Module | Mục tiêu và file chính | Tiêu chí xong đo được | Lệnh kiểm | Giờ |
|---|---|---|---|---:|
| **M0 — Preflight** | Docker/compose/Make, `tools.lock.json`, prototype CPI/LiteSVM | Build và load `.so`; token CPI chạy; đổi Clock được; lần chạy lại tắt mạng; có số đo tốc độ | `make doctor`, `make build`, `make test-program FILTER=smoke` | 2 |
| **M1 — Schema** | `state/`, constants, errors, PDA helpers | Sizes đúng `119/107/124`; seeds Rust/TS thống nhất; fields bất biến được chốt | `make test-program FILTER=layout` | 3 |
| **M2 — Shop/quyền** | `create_shop`, `add_support`, `set_support`, events | Đúng signer; revoke/re-enable; quota không reset cùng kỳ; revision kiểm được | `make test-program FILTER=permissions` | 3 |
| **M3 — Payment** | `pay_order`, vault init, seed fixtures | Token vào đúng vault; payer/deadline đúng; ID tăng; failure không để account dở | `make test-program FILTER=payment` | 4 |
| **M4 — Refund** | `refund`, quota/period logic | Payer/order/quota/time/revision/CAS đều ép on-chain; CPI lỗi rollback; test hai thứ tự race | `make test-program FILTER=refund` | 6 |
| **M5 — Settle/close** | `settle`, `close_order` | Không rút sớm; đúng merchant; đúng nơi nhận rent; donation không khóa cleanup; ID không tái dùng | `make test-program FILTER=settlement` | 4 |
| **M6 — Kiểm tấn công** | `attacks.rs`, `properties.rs`, test matrix | Mỗi hàng threat model có test; conservation sau từng bước; 100×100 sequence tái hiện được | `make test-program`, `make test-property` | 5 |
| **M7 — SDK** | `packages/sdk`, `sync-idl.ts`, seed/smoke scripts | Không encode binary tay; tiền không dùng float; cùng builder chạy frontend/script; IDL không lệch | `make sync-idl`, `make test-sdk` | 3 |
| **M8 — Giao diện** | Bốn màn, wallet integration, receipts/errors | Ví thật chạy được; đọc đúng state; mọi broadcast có signature/link; sai quyền được giải thích | `make check-web`, `make build-web`, smoke thủ công | 5 |
| **M9 — Judge mode** | Browser signers, API, Redis budget/session | Không extension/faucet; không lộ khóa quỹ; retry không cấp trùng; 10 phiên mới thử được luồng chính | `make test-funder`, `make smoke-devnet`, đo live | 5–7 |
| **M10 — Release/repo** | CI, manifests, README, LICENSE, hosting | CI xanh; clean checkout dùng Docker chạy được; deployment trùng artifact; ghi rõ prebuild/in-event | `make test`, `make build-web`, `make smoke-devnet` | 3 |
| **M11 — Demo** | `docs/DEMO.md`, video, live checklist | Video ≤170 giây; người khác mở link tự thử; code/test evidence tìm được nhanh | Chạy lại kịch bản trên release | 2 |

**Tổng khoảng 45–47 giờ**, cộng 8–10 giờ dự phòng: **53–57 giờ**. Đây là giờ làm việc tập trung, không phải thời gian chờ máy. tác giả mới Rust có thể cần thêm thời gian; phần toolchain, program và test nên bắt đầu trước ngày thi.

Phụ thuộc:

```text
M0 → M1 → M2/M3 → M4 → M5 → M6
          └───────────────→ M7 → M8 → M9
M6 + M9 → M10 → M11
```

Trong lịch một người, các nhánh trên vẫn được xử lý lần lượt. Deploy smoke sớm sau khi có payment/refund đầu tiên, không đợi UI hoàn chỉnh.

Phân bổ đề xuất:

- **25–26/11:** M0–M4, chuẩn bị quỹ và deployment thử.
- **27/11:** M5–M7, khóa logic giữ tiền/quyền.
- **28/11:** M8–M9, hosting và thử bằng người ngoài.
- **29/11:** M10–M11, sửa lỗi demo/release và nộp trước deadline thực tế.

Đối chiếu giờ UTC trong dashboard khi có; `PROGRESS.md` hiện chưa xác định giờ đóng cổng chính xác.

**Có thể cắt khi trễ:**

- Cắt đầu tiên: Blink, animation, theme, nhiều ngôn ngữ, dashboard thống kê.
- Rút UI thành các tab đơn giản; giữ đủ bốn luồng.
- Giảm độ rộng random test trong lúc phát triển, chạy đủ mức release khi chốt.
- Token-2022, rolling quota, backend indexer và tích hợp checkout thật để sau.

**Phải giữ:** on-chain constraints, đủ 7 instruction/lifecycle, test từng tấn công, conservation, devnet deployment, SDK dùng chung, lỗi rõ và Judge mode thật.

## 12. Demo dưới 3 phút và bằng chứng chấm điểm

Mục tiêu **165–170 giây**, chừa biên so với giới hạn 3 phút. Dùng shop demo cửa sổ 90 giây; giao dịch và thời gian chờ đều thật.

| Khung | Thời gian | Nội dung |
|---|---:|---|
| **1. Vấn đề và thanh toán** | 0–30 giây | “Tôi muốn support xử lý hoàn đơn mà không giao cả ví shop.” Khách trả `100`; mở Order/vault và deadline. |
| **2. Quyền có giới hạn** | 30–60 giây | Owner cho quota `30`; support thử hoàn vào token account của mình, program từ chối. |
| **3. Hoàn hợp lệ** | 60–90 giây | Hoàn `20` đúng payer; payer tăng `20`, vault còn `80`, quota còn `10`; thử thêm `15` bị chặn. |
| **4. Thu hồi ngay** | 90–120 giây | Owner revoke thành transaction riêng; support thử tiếp và bị từ chối. Mở log/Explorer. |
| **5. Khóa tiền và kết quả** | 120–170 giây | Hiện lần settle sớm đã thất bại; sau deadline settle `80`, thu rent. Chốt link Judge guide, repo và test evidence. |

Lần settle sớm có thể thực hiện ở khung 1–2 và giữ receipt trong timeline để mở ở khung 5. Refund/revoke phải hoàn tất trước deadline; nếu video thực tế không đủ nhịp thì tăng cửa sổ demo và dùng một đơn cũ đủ hạn để minh họa settlement, ghi rõ đó là đơn khác.

| Tiêu chí | Bằng chứng cần show |
|---|---|
| Product clarity | Một tình huống cụ thể, ba vai, số tiền/quota đổi nhìn thấy được |
| Real-world impact | Nhu cầu giao quyền support; phản hồi phỏng vấn thật nếu có; thừa nhận chi phí khóa dòng tiền |
| Demo quality | Giao dịch hợp lệ và bị chặn thật, dưới 3 phút, lỗi đọc được |
| Deployment | URL live, program/mint devnet, Explorer; Judge mode không cần cài ví |
| Repo quality | Docker, lockfiles, CI xanh, kiến trúc, test matrix, LICENSE và build log theo thời gian |
| Solana/SDK depth | PDA escrow từng đơn, CPI token, quota atomic, quyền cập nhật, Clock, lifecycle/rent và client IDL dùng chung |
| Vòng 2 đọc code/live | README chỉ đúng handler/test tương ứng; có thể tái hiện tấn công và kiểm state qua RPC/Explorer |
| Founder-market fit | tác giả giải thích được nghiệp vụ support và ranh giới quyền; không dùng kinh nghiệm cá nhân để thay bằng chứng thị trường |

Không tuyên bố đây là ý tưởng đầu tiên hoặc đã chứng minh nhu cầu thương mại. Khác biệt muốn chứng minh là **quyền chi tiền gắn với đơn, payer và phần chưa hoàn**, bên cạnh quota nhân viên.

## 13. Rủi ro lớn nhất, kiểm trong hai giờ đầu và điều chưa chắc

### 13.1. Hai rủi ro lớn nhất

**Kỹ thuật:** Docker amd64 giả lập trên Mac, Rust dependency graph và API Anchor 1.0.2 có thể làm vòng lặp quá chậm hoặc không tương thích.

**Sản phẩm:** merchant có thể muốn support được phân quyền nhưng không chấp nhận giữ toàn bộ tiền trong cửa sổ hoàn. Khi đó cần mô hình dự trữ khác; không được lặng lẽ bỏ luật bảo vệ khách của thiết kế này.

Rủi ro demo tiếp theo là bootstrap không cần ví phụ thuộc quỹ/API/RPC, chứ không nằm hoàn toàn trong program.

### 13.2. Hai giờ đầu của giai đoạn triển khai

| Khoảng thời gian | Kiểm gì | Bằng chứng cần thu |
|---|---|---|
| 0–20 phút | Pull image, xác nhận kiến trúc/version; trao đổi ngắn với một chủ shop/SaaS nếu liên hệ được | `tools.lock`, thời gian tải; câu trả lời về quyền support và việc khóa tiền |
| 20–65 phút | Build prototype Anchor, token CPI và load bằng LiteSVM; kiểm đổi Clock | `.so` chạy được, test signature/CPI/deadline thành công; số đo cold/warm |
| 65–95 phút | Chạy lại network tắt; deploy prototype devnet bằng ví đã nạp | Test offline thật, deployment signature, token transfer thật |
| 95–120 phút | Browser client dựng/ký giao dịch, hiện lỗi program; thử bootstrap khóa tạm | Receipt có Explorer, lỗi sai destination hoặc sai điều kiện từ program, đánh giá thời gian mở phiên |

Nếu cold build quá chậm thì chuyển sớm sang Docker amd64 trên runner x86; ghi lại nguyên nhân. Không dùng hết hai giờ chỉ để chờ cùng một cấu hình mà chưa đo được tiến triển.

Prototype trong đợt kiểm này chỉ chứng minh toolchain và đường tích hợp. Nó chưa thay thế bộ test/review của sản phẩm hoàn chỉnh.

### 13.3. Các điểm chưa kiểm được trong phiên thiết kế

- **Chưa pull image, build, test, deploy hoặc chạy frontend.** Các kiểm tra ở trên là kế hoạch, không phải kết quả đã đạt.
- Metadata upstream đã đối chiếu cho bộ version; **chưa chứng minh chúng compile và hoạt động cùng nhau**. M0 là cổng kiểm bắt buộc.
- Chưa chốt digest Node, phiên bản Rust/platform-tools thực tế và toàn bộ dependency graph.
- LiteSVM `0.8.2` không đại diện hoàn toàn feature set devnet tháng 11/2026; phải giữ smoke với program thật trên devnet.
- Chưa xác minh hành vi prefunded PDA và close/reinit bằng đúng bản build; test này không được bỏ.
- Chưa biết warm build trên máy Mac của tác giả nhanh đến đâu.
- Chưa đo mức SOL deploy, rent hiện tại, ngân sách mỗi phiên hoặc khả năng RPC chịu nhiều giám khảo.
- Chưa đo mục tiêu Judge mode 60 giây trên deployment công khai; cần ít nhất 10 phiên mới và một người ngoài tự thao tác.
- Vercel + Upstash là phương án hosting đề xuất; tài khoản, cấu hình runtime, giới hạn dịch vụ và secret chưa được thiết lập.
- Chưa kiểm mức tương thích ví/browser thực tế. Cần thử ít nhất một extension wallet và browser không cài ví.
- Chưa phỏng vấn người dùng để chứng minh họ cần cách phân quyền này và chấp nhận khóa dòng tiền.
- Chưa chứng minh khoảng trống cạnh tranh là độc nhất; định vị sản phẩm cần giữ hẹp và có bằng chứng.
- Chưa có program ID, mint address, URL live hoặc hash release thật; chỉ điền sau deployment.
- Chưa có giờ UTC chính xác của deadline và các điều kiện nộp cuối cùng trong dashboard.
- Thiết kế và test hackathon chưa tương đương kiểm toán bảo mật độc lập cho tiền thật.