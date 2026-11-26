import type { StepResult } from '../useDemo';

type Props = { results: StepResult[] };

function expectation(result: StepResult): string {
  return result.expected.kind === 'success'
    ? 'thành công'
    : `bị chặn (${result.expected.programError})`;
}

export function TxLog({ results }: Props) {
  return (
    <section className="card">
      <h2>Kết quả giao dịch</h2>
      {results.length === 0 && <p>Chưa có transaction.</p>}
      {results.map((result, index) => (
        <p className="receipt" key={`${result.id}-${index}`}>
          <strong>
            {result.succeeded
              ? '✅ Thành công'
              : result.failureKind === 'on-chain'
                ? '❌ Thất bại on-chain'
                : result.failureKind === 'simulation'
                  ? '⚠️ Simulation/preflight'
                  : result.failureKind === 'rpc'
                    ? '⚠️ Lỗi mạng/RPC'
                    : '❌ Bị từ chối'}
          </strong>{' '}
          · {result.label} · {result.message}
          {result.errorCode && ` · Lỗi: ${result.errorCode}`}
          {' · '}
          {result.matchesExpectation ? (
            <span className="expected">
              Khớp mong đợi ({expectation(result)})
            </span>
          ) : (
            <strong className="mismatch">
              KẾT QUẢ KHÁC MONG ĐỢI ({expectation(result)})
            </strong>
          )}
          {result.signature && (
            <>
              {' · '}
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
      ))}
    </section>
  );
}
