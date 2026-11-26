import type { StepResult } from '../useDemo';

type Props = {
  busy: boolean;
  result?: StepResult;
  onRun(): void;
};

export function OldWayCard({ busy, result, onRun }: Props) {
  return (
    <article className="card">
      <h2>Cách cũ: Tuấn lấy được 100 — shop mất tiền</h2>
      <p>
        Tuấn và shop dùng chung ví; ai có quyền ký đều có thể chuyển tiền đi.
      </p>
      <button disabled={busy} onClick={onRun}>
        Tuấn gửi 100 về ví mình
      </button>
      <p className="step-result">
        {result
          ? `${result.succeeded ? '✅' : '❌'} ${result.message}${result.matchesExpectation ? '' : ' — Kết quả khác dự kiến.'}`
          : 'Chưa chạy — bấm để xem kết quả.'}
        {result?.signature && (
          <>
            {' '}
            ·{' '}
            <a
              href={`https://explorer.solana.com/tx/${result.signature}?cluster=devnet`}
              target="_blank"
              rel="noreferrer"
            >
              Explorer
            </a>
          </>
        )}
      </p>
      {result && !result.matchesExpectation && (
        <strong className="mismatch">Kết quả khác mong đợi</strong>
      )}
    </article>
  );
}
