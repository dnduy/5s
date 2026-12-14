// Biểu đồ dashboard vẽ bằng SVG/HTML thuần (không thêm thư viện), theo bản demo.
import Link from "next/link";
import { fmtNum, fmtVN } from "@/lib/dates";
import { FIVE_S, fiveSColors, fiveSLabels, severityLabels, type FiveS, type Severity } from "@/lib/labels";

export interface TrendPoint {
  code: string;
  name: string;
  score: number | null;
}

/** Đường xu hướng qua các kỳ; điểm dự báo (P11) vẽ nét đứt màu vàng nếu có. */
export function TrendChart({ points, forecast, label }: { points: TrendPoint[]; forecast?: number | null; label: string }) {
  const W = 340;
  const H = 190;
  const left = 34;
  const right = 330;
  const top = 20;
  const bottom = 160;
  const vals = points.map((p) => p.score).filter((v): v is number => v !== null);
  if (forecast !== undefined && forecast !== null) vals.push(forecast);
  if (!vals.length) return <p className="hint">Chưa có kỳ nào đã đóng để vẽ xu hướng.</p>;
  const lo = Math.max(0, Math.floor((Math.min(...vals) - 5) / 5) * 5);
  const hi = Math.min(100, Math.ceil((Math.max(...vals) + 5) / 5) * 5);
  const n = points.length + (forecast != null ? 1 : 0);
  const x = (i: number) => (n <= 1 ? (left + right) / 2 : left + 16 + (i * (right - left - 24)) / (n - 1));
  const y = (v: number) => bottom - ((v - lo) / Math.max(1, hi - lo)) * (bottom - top);
  const pts = points.map((p, i) => (p.score === null ? null : { x: x(i), y: y(p.score), v: p.score, code: p.code }));
  const path = pts
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const last = [...pts].reverse().find((p) => p !== null);
  const mid = Math.round((lo + hi) / 2);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label}>
      <line x1={left} y1={top} x2={left} y2={bottom} stroke="var(--line)" />
      <line x1={left} y1={bottom} x2={right} y2={bottom} stroke="var(--line)" />
      <line x1={left} y1={y(mid)} x2={right} y2={y(mid)} stroke="var(--line)" strokeDasharray="3 4" />
      {[hi, mid, lo].map((v) => (
        <text key={v} x={28} y={y(v) + 4} textAnchor="end" fontSize="9.5" fill="var(--faint)">
          {v}
        </text>
      ))}
      <path d={path} fill="none" stroke="var(--primary)" strokeWidth="2.6" strokeLinecap="round" />
      {forecast != null && last && (
        <>
          <path d={`M${last.x} ${last.y} L${x(n - 1)} ${y(forecast)}`} fill="none" stroke="var(--amber)" strokeWidth="2.6" strokeDasharray="5 4" />
          <circle cx={x(n - 1)} cy={y(forecast)} r="3.6" fill="var(--amber)" />
          <text x={x(n - 1)} y={y(forecast) - 12} fontSize="10" fontWeight="700" fill="var(--amber)" textAnchor="middle">
            {fmtNum(forecast)}
          </text>
        </>
      )}
      {pts.map(
        (p, i) =>
          p && (
            <g key={i}>
              <circle cx={p.x} cy={p.y} r="3.6" fill="var(--primary)" />
              <text x={p.x} y={p.y - 12} fontSize="10" fontWeight="700" fill="var(--ink)" textAnchor="middle">
                {fmtNum(p.v)}
              </text>
            </g>
          ),
      )}
      {points.map((p, i) => (
        <text key={p.code} x={x(i)} y={176} fontSize="9" fill="var(--muted)" textAnchor="middle">
          {shortCode(p.code)}
        </text>
      ))}
    </svg>
  );
}

/** Rút mã kỳ cho trục ngang: lấy phần cuối sau dấu gạch. */
function shortCode(code: string) {
  const parts = code.split("-");
  return parts.length > 1 ? parts.slice(-2).join("-") : code;
}

export function SBars({ scores }: { scores: Record<FiveS, number | null> }) {
  return (
    <div>
      {FIVE_S.map((s) => (
        <div className="srow" key={s}>
          <div className="sname">{fiveSLabels[s]}</div>
          <div className="sbar">
            <i style={{ width: `${scores[s] ?? 0}%`, background: fiveSColors[s] }} />
          </div>
          <div className="sval">{fmtNum(scores[s], 0)}</div>
        </div>
      ))}
    </div>
  );
}

/** Ô bản đồ nhiệt: tô màu theo ngưỡng xếp loại, luôn kèm số. */
export function heatClass(score: number | null, t: { excellent: number; good: number; pass: number }) {
  if (score === null) return "heat-none";
  if (score >= t.excellent) return "heat-xs";
  if (score >= t.good) return "heat-tot";
  if (score >= t.pass) return "heat-dat";
  return "heat-kem";
}

export interface TaskItem {
  id: string;
  code: string;
  description: string;
  severity: Severity;
  dueOn: string | null;
  unitName: string;
  areaName: string;
}

export function TaskRow({ t, today }: { t: TaskItem; today: string }) {
  const over = !!t.dueOn && t.dueOn < today;
  return (
    <Link className="task" href={`/corrective/${t.id}`}>
      <span className="dot" style={{ background: over ? "var(--red)" : "var(--amber)" }} />
      <div>
        <b>{t.description}</b>
        <p>
          {t.unitName} · {t.areaName} · {severityLabels[t.severity]}
        </p>
      </div>
      <div className="meta">
        <span className={`pill ${over ? "pill-over" : "pill-soon"}`}>{over ? "Quá hạn" : "Sắp đến hạn"}</span>
        <div className="due" style={{ marginTop: 4 }}>
          Hạn {fmtVN(t.dueOn)}
        </div>
      </div>
    </Link>
  );
}
