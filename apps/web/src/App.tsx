import { BalanceGrid } from './components/BalanceGrid';
import { OldWayCard } from './components/OldWayCard';
import { RefundDeskSteps } from './components/RefundDeskSteps';
import { TxLog } from './components/TxLog';
import { PROGRAM_ID } from '@refund-desk/sdk';
import { useDemo } from './useDemo';

export default function App() {
  const demo = useDemo();
  const createShopStep = demo.scenario.find(({ id }) => id === 'create-shop');
  const oldWayResult = demo.results.find(({ id }) => id === 'old-way-transfer');
  const status = !demo.manifest
    ? 'Chưa có manifest: chạy seed-devnet với keys/devnet-deployer.json và đủ SOL.'
    : demo.manifest.programId !== PROGRAM_ID.toBase58()
      ? 'Program ID trong manifest không khớp IDL.'
      : !demo.ready
        ? 'Program chưa deploy trên devnet hoặc VITE_DEMO_WALLETS chưa có trong .env.local.'
        : 'Kết nối demo local sẵn sàng.';

  return (
    <main>
      <header>
        <div className="eyebrow">DEMO DEVNET · REFUNDDESK</div>
        <h1>Support làm sai vẫn không lấy được tiền của shop.</h1>
        <p className="quote">
          “Tôi chỉ muốn nhân viên hỗ trợ khách, không phải giao tiền shop cho
          họ.” <b>— Mai, chủ shop</b>
        </p>
        <button
          className="primary"
          disabled={
            demo.busy ||
            !demo.ready ||
            !createShopStep ||
            demo.completed['create-shop'] === true
          }
          onClick={() => {
            if (createShopStep) void demo.runStep(createShopStep);
          }}
        >
          Bắt đầu demo · tạo shop và cấp hạn mức
        </button>
        <p className="notice">{status}</p>
      </header>

      <section className="columns">
        <OldWayCard
          busy={demo.busy || !demo.ready}
          result={oldWayResult}
          onRun={() => void demo.runOldWay()}
        />
        <RefundDeskSteps
          steps={demo.scenario}
          completed={demo.completed}
          busy={demo.busy}
          ready={demo.ready}
          onRun={(step) => void demo.runStep(step)}
        />
      </section>

      <BalanceGrid balances={demo.balances} />
      <div className="controls">
        <button
          disabled={demo.busy}
          onClick={() => void demo.refreshBalances()}
        >
          Cập nhật số dư on-chain
        </button>
        <button
          disabled={demo.busy || !demo.shopReady || demo.nextOrderId === 0n}
          onClick={() => void demo.reset()}
        >
          Đặt lại / order mới
        </button>
      </div>
      <TxLog results={demo.results} />
      <footer>
        Program: {PROGRAM_ID.toBase58()} · Mint:{' '}
        {demo.manifest?.mint ?? 'chưa seed'}. DemoUSD không có giá trị USD.
      </footer>
    </main>
  );
}
