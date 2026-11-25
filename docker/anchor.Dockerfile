# Toolchain image dùng cho mọi lệnh build/test Solana của dự án.
# Gốc: image chính thức Anchor 1.0.2 (Agave 3.1.10, Rust 1.95, platform-tools v1.52) — chỉ có linux/amd64.
# Image gốc cài mọi thứ dưới /root (quyền 700) → mở quyền đọc để chạy bằng user thường (runner dùng -u <uid>, HOME=/tmp).
# cargo build-sbf cần GHI vào rustup + platform-tools (rustup toolchain link) → mở quyền ghi cho đúng 3 thư mục đó.
FROM --platform=linux/amd64 solanafoundation/anchor:v1.0.2
RUN chmod 755 /root \
 && chmod -R a+rwX /root/.rustup /root/.cache/solana /root/.local/share/solana \
 && mkdir -p /tmp/.cache /tmp/.config && chmod 1777 /tmp/.cache /tmp/.config \
 && ln -s /root/.cache/solana /tmp/.cache/solana
ENV RUSTUP_HOME=/root/.rustup \
    CARGO_HOME=/tmp/cargo-home \
    PATH=/root/.cargo/bin:/root/.nvm/versions/node/v20.18.0/bin:/root/.local/share/solana/install/active_release/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
WORKDIR /work
