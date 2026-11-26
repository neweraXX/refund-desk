import type { StepResult } from '../useDemo';

type Props = {
  busy: boolean;
  result?: StepResult;
  onRun(): void;
};

export function OldWayCard({ busy, result, onRun }: Props) {
  return (
    <article className="card">
      <h2>
        Cách cũ <small>Ví chung</small>
      </h2>
      <p>Tuấn và shop cùng dùng một ví. Không có luật phân quyền.</p>
      <button disabled={busy} onClick={onRun}>
        Tuấn gửi 100 về ví mình
      </button>
      <p>
        {result
          ? `${result.succeeded ? '✅' : '❌'} ${result.message}`
          : 'Chưa thực hiện'}
      </p>
      {result && !result.matchesExpectation && (
        <strong className="mismatch">Kết quả khác mong đợi</strong>
      )}
      {result?.signature && (
        <a
          href={`https://explorer.solana.com/tx/${result.signature}?cluster=devnet`}
          target="_blank"
          rel="noreferrer"
        >
          Xem transaction
        </a>
      )}
    </article>
  );
}
