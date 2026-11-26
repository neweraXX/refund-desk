// Thư viện Solana JS v1 (web3.js, spl-token, Anchor) dùng Buffer của Node.
// Trình duyệt không có sẵn → gắn polyfill vào globalThis. File này phải được import ĐẦU TIÊN trong main.tsx.
import { Buffer } from 'buffer';

if (!('Buffer' in globalThis)) {
  (globalThis as typeof globalThis & { Buffer: typeof Buffer }).Buffer = Buffer;
}
