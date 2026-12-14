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
export function TrendChart({
  points,
  forecast,
  label,
}: {
  points: TrendPoint[];
  forecast?: number | null;
  label: string;
}) {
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
  const pts = points.map((p, i) =>
    p.score === null ? null : { x: x(i), y: y(p.score), v: p.score, code: p.code },
  );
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
          <path
            d={`M${last.x} ${last.y} L${x(n - 1)} ${y(forecast)}`}
            fill="none"
            stroke="var(--amber)"
            strokeWidth="2.6"
            strokeDasharray="5 4"
          />
          <circle cx={x(n - 1)} cy={y(forecast)} r="3.6" fill="var(--amber)" />
          <text
            x={x(n - 1)}
            y={y(forecast) - 12}
            fontSize="10"
            fontWeight="700"
            fill="var(--amber)"
            textAnchor="middle"
          >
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

/**
 * Biểu đồ dự báo một khu vực (theo bản demo): điểm thực tế, điểm dự báo nét đứt, dải khoảng tin cậy
 * và đường ngưỡng Đạt, Tốt. Dự báo chỉ để tham khảo.
 */
export function ForecastChart({
  points,
  forecast,
  thresholds,
  label,
}: {
  points: { code: string; score: number }[];
  forecast: { score: number; low: number; high: number };
  thresholds: { good: number; pass: number };
  label: string;
}) {
  const W = 340;
  const H = 200;
  const left = 34;
  const right = 330;
  const top = 16;
  const bottom = 162;
  const vals = [...points.map((p) => p.score), forecast.low, forecast.high, thresholds.pass];
  const lo = Math.max(0, Math.floor((Math.min(...vals) - 5) / 5) * 5);
  const hi = Math.min(100, Math.ceil((Math.max(...vals, thresholds.good) + 5) / 5) * 5);
  const n = points.length + 1;
  const x = (i: number) => left + 12 + (i * (right - left - 20)) / Math.max(1, n - 1);
  const y = (v: number) => bottom - ((v - lo) / Math.max(1, hi - lo)) * (bottom - top);
  const last = points.at(-1);
  const fx = x(n - 1);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.score).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label}>
      <line x1={left} y1={top} x2={left} y2={bottom} stroke="var(--line)" />
      <line x1={left} y1={bottom} x2={right} y2={bottom} stroke="var(--line)" />
      {[
        { v: thresholds.pass, t: `Ngưỡng Đạt = ${thresholds.pass}`, c: "var(--red)" },
        { v: thresholds.good, t: `Ngưỡng Tốt = ${thresholds.good}`, c: "var(--faint)" },
      ].map((l) =>
        l.v >= lo && l.v <= hi ? (
          <g key={l.t}>
            <line
              x1={left}
              y1={y(l.v)}
              x2={right}
              y2={y(l.v)}
              stroke={l.c}
              strokeDasharray="3 4"
              opacity=".65"
            />
            <text x={right - 2} y={y(l.v) - 5} textAnchor="end" fontSize="9.5" fill={l.c} fontWeight="700">
              {l.t}
            </text>
          </g>
        ) : null,
      )}
      {last && (
        <path
          d={`M${x(n - 2)} ${y(last.score)} L${fx} ${y(forecast.high)} L${fx} ${y(forecast.low)} Z`}
          fill="var(--amber)"
          opacity=".16"
        />
      )}
      <path d={path} fill="none" stroke="var(--primary)" strokeWidth="2.6" strokeLinecap="round" />
      {last && (
        <path
          d={`M${x(n - 2)} ${y(last.score)} L${fx} ${y(forecast.score)}`}
          fill="none"
          stroke="var(--amber)"
          strokeWidth="2.6"
          strokeDasharray="5 4"
        />
      )}
      <line
        x1={fx}
        y1={y(forecast.high)}
        x2={fx}
        y2={y(forecast.low)}
        stroke="var(--amber)"
        strokeWidth="1.5"
      />
      <g fill="var(--primary)">
        {points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.score)} r="3.6" />
        ))}
      </g>
      <circle cx={fx} cy={y(forecast.score)} r="3.6" fill="var(--amber)" />
      <g fontSize="9.5" fill="var(--muted)" textAnchor="middle">
        {points.map((p, i) => (
          <text key={p.code} x={x(i)} y={178}>
            {shortCode(p.code)}: {fmtNum(p.score, 0)}
          </text>
        ))}
        <text x={fx} y={178} fill="var(--amber)" fontWeight="700">
          Kỳ tới*: {fmtNum(forecast.score, 0)}
        </text>
      </g>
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
