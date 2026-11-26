import type { ScenarioStep } from '../scenario';
import type { StepResult } from '../useDemo';

type Props = {
  steps: ScenarioStep[];
  completed: Record<string, boolean>;
  results: StepResult[];
  busy: boolean;
  ready: boolean;
  onRun(step: ScenarioStep): void;
};

export function RefundDeskSteps({
  steps,
  completed,
  results,
  busy,
  ready,
  onRun,
}: Props) {
  return (
    <article className="card">
      <h2>RefundDesk: bị chặn — tiền vẫn trong két</h2>
      {steps
        .filter((step) => step.id !== 'old-way-transfer')
        .map((step) => (
          <div className="step" key={step.id}>
            <div className="step-action">
              {step.id !== 'create-shop' && (
                <button
                  disabled={!ready || busy || completed[step.id] === true}
                  onClick={() => onRun(step)}
                >
                  {step.label}
                </button>
              )}
              {step.id === 'create-shop' && <strong>{step.label}</strong>}
              {results.find((result) => result.id === step.id) &&
                (() => {
                  const result = results.find((item) => item.id === step.id)!;
                  return (
                    <p
                      className={
                        result.matchesExpectation
                          ? 'step-result'
                          : 'step-result mismatch'
                      }
                    >
                      {result.succeeded ? '✅' : '❌'} {result.message}{' '}
                      {!result.matchesExpectation && (
                        <strong>Kết quả khác dự kiến.</strong>
                      )}{' '}
                      {result.signature && (
                        <a
                          href={`https://explorer.solana.com/tx/${result.signature}?cluster=devnet`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Explorer
                        </a>
                      )}
                    </p>
                  );
                })()}
            </div>
          </div>
        ))}
    </article>
  );
}
