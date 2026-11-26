import type { ScenarioStep } from '../scenario';

type Props = {
  steps: ScenarioStep[];
  completed: Record<string, boolean>;
  busy: boolean;
  ready: boolean;
  onRun(step: ScenarioStep): void;
};

export function RefundDeskSteps({
  steps,
  completed,
  busy,
  ready,
  onRun,
}: Props) {
  return (
    <article className="card">
      <h2>
        RefundDesk <small>Escrow + hạn mức</small>
      </h2>
      {steps
        .filter(
          (step) => step.id !== 'old-way-transfer' && step.id !== 'create-shop',
        )
        .map((step) => (
          <div className="step" key={step.id}>
            <button
              disabled={!ready || busy || completed[step.id] === true}
              onClick={() => onRun(step)}
            >
              {step.label}
            </button>
            <span>
              {step.expected.kind === 'failure'
                ? `Mong đợi: bị chặn · ${step.expected.programError}`
                : 'Mong đợi: thành công'}
            </span>
          </div>
        ))}
      <p className="notice">
        Chỉ các thao tác dự kiến bị chặn mới dùng skipPreflight=true để có lỗi
        transaction thật trên devnet.
      </p>
    </article>
  );
}
