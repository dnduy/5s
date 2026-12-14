import { fmtNum } from "@/lib/dates";
import { classificationLabels, classificationPill, type Classification } from "@/lib/labels";

/** Pill xếp loại: luôn có chữ, không chỉ dựa vào màu. */
export function ClassPill({ value }: { value: Classification | null | undefined }) {
  if (!value) return <span className="pill pill-gray">Chưa có điểm</span>;
  return <span className={`pill ${classificationPill[value]}`}>{classificationLabels[value]}</span>;
}

/** Điểm kèm thanh ngang nhỏ như bản demo. */
export function ScoreBar({ score }: { score: number | null | undefined }) {
  if (score === null || score === undefined) return <span className="muted">-</span>;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <b className="num">{fmtNum(score)}</b>
      <span className="bar-mini" aria-hidden="true">
        <i style={{ width: `${Math.max(0, Math.min(100, score))}%` }} />
      </span>
    </span>
  );
}
