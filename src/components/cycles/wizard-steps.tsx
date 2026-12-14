const STEPS = ["Thông tin và đơn vị", "Bộ tiêu chí", "Hạn và mở chu kỳ"];

/** Thanh 3 bước của wizard mở chu kỳ. */
export function WizardSteps({ step }: { step: 1 | 2 | 3 }) {
  return (
    <div className="flow" aria-label="Các bước mở chu kỳ">
      {STEPS.map((s, i) => (
        <span key={s} style={{ display: "contents" }}>
          {i > 0 && <span className="flow-arrow">›</span>}
          <span className={`flow-step${step === i + 1 ? " on" : ""}`} aria-current={step === i + 1 ? "step" : undefined}>
            {i + 1}. {s}
          </span>
        </span>
      ))}
    </div>
  );
}
