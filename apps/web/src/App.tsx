import { useMemo } from 'react';
import { BalanceGrid } from './components/BalanceGrid';
import { OldWayCard } from './components/OldWayCard';
import { RefundDeskSteps } from './components/RefundDeskSteps';
import { TxLog } from './components/TxLog';
import { PROGRAM_ID } from '@refund-desk/sdk';
import { useDemo } from './useDemo';
import { MoneyFlow } from './components/story/money-flow';
import { buildStoryData } from './story';

export default function App() {
  const demo = useDemo();
  const storyData = useMemo(
    () => buildStoryData(demo.results, demo.balanceSnapshots, demo.manifest),
    [demo.balanceSnapshots, demo.manifest, demo.results],
  );
  const programUrl = demo.manifest
    ? `https://explorer.solana.com/address/${encodeURIComponent(demo.manifest.programId)}?cluster=devnet`
    : undefined;
  const oldWayResult = demo.results.find(({ id }) => id === 'old-way-transfer');
  const status = !demo.manifest
    ? 'Chưa có manifest: chạy seed-devnet với keys/devnet-deployer.json và đủ SOL.'
    : demo.manifest.programId !== PROGRAM_ID.toBase58()
      ? 'Program ID trong manifest không khớp IDL.'
      : !demo.ready
        ? 'Program chưa deploy trên devnet hoặc thiếu funder/payer/sharedWallet trong VITE_DEMO_WALLETS.'
        : 'Kết nối demo local sẵn sàng.';

  return (
    <main className="rd-page">
      <MoneyFlow
        data={storyData}
        source={storyData.source}
        programUrl={programUrl}
      />
      <header className="rd-hero">
        <div className="rd-eyebrow">DEMO DEVNET · REFUNDDESK</div>
        <h1>Mai muốn Tuấn hoàn tiền ca đêm, mà tiền shop vẫn an toàn.</h1>
        <p className="rd-quote">
          Khách trả 100, xin hoàn 20 vì một phần khoá học lỗi.{' '}
          <b>— Câu chuyện của Mai, Tuấn và khách</b>
        </p>
        <button
          className="rd-primary"
          disabled={demo.busy || !demo.ready}
          onClick={() => void demo.runAll()}
        >
          ▶ Chạy cả câu chuyện
        </button>
        <button
          className="rd-manual-start"
          disabled={demo.busy || !demo.ready}
          onClick={() => void demo.startDemo()}
        >
          Tạo phiên để bấm từng bước
        </button>
        <p className="rd-notice">
          {demo.ready
            ? 'Sẵn sàng chạy trên Solana devnet.'
            : 'Bản demo chưa sẵn sàng; xem chi tiết kỹ thuật bên dưới.'}
        </p>
      </header>

      <h2 className="rd-manual-heading">Tự thử từng bước</h2>
      <section className="columns rd-columns">
        <OldWayCard
          busy={demo.busy || !demo.ready || !demo.shopReady}
          result={oldWayResult}
          onRun={() => void demo.runOldWay()}
        />
        <RefundDeskSteps
          steps={demo.scenario}
          completed={demo.completed}
          results={demo.results}
          busy={demo.busy}
          ready={demo.ready && demo.shopReady}
          onRun={(step) => void demo.runStep(step)}
        />
      </section>

      <BalanceGrid balances={demo.balances} changed={demo.changedBalances} />
      <div className="controls rd-controls">
        <button
          disabled={demo.busy}
          onClick={() => void demo.refreshBalances()}
        >
          Cập nhật số dư
        </button>
        <button
          disabled={demo.busy || !demo.ready}
          onClick={() => void demo.startDemo()}
        >
          Đặt lại · tạo phiên mới
        </button>
      </div>
      <details className="technical">
        <summary>Chi tiết kỹ thuật cho giám khảo</summary>
        <p>
          Program ID: <code>{PROGRAM_ID.toBase58()}</code>
        </p>
        <p>
          Mint: <code>{demo.manifest?.mint ?? 'chưa seed'}</code>. Token thử
          nghiệm, không có giá trị USD.
        </p>
        <p>
          Lỗi on-chain dự kiến: WrongRefundDestination, QuotaExceeded,
          PermissionRevoked.
        </p>
        <p>
          skipPreflight chỉ bật cho giao dịch dự kiến bị từ chối, để giao dịch
          được ghi nhận và có bằng chứng Explorer.
        </p>
        {demo.session && (
          <p>
            Ví phiên · Owner:{' '}
            <a
              href={`https://explorer.solana.com/address/${demo.session.owner.publicKey.toBase58()}?cluster=devnet`}
              target="_blank"
              rel="noreferrer"
            >
              {demo.session.owner.publicKey.toBase58()}
            </a>{' '}
            · Support:{' '}
            <a
              href={`https://explorer.solana.com/address/${demo.session.support.publicKey.toBase58()}?cluster=devnet`}
              target="_blank"
              rel="noreferrer"
            >
              {demo.session.support.publicKey.toBase58()}
            </a>
          </p>
        )}
        {!demo.ready && <p>{status}</p>}
      </details>
    </main>
  );
}
