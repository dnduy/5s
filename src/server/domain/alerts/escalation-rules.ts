import { diffDaysISO } from "@/lib/dates";

export type AlertLevel = "remind" | "warning" | "escalated";
export type RecipientGroup = "unit_focal" | "responsible" | "unit_head" | "coordinator";

export interface EscalationStage {
  level: AlertLevel;
  /** Mốc dùng trong dedupe_key: remind, warning, esc3, esc7... */
  stage: string;
  recipients: RecipientGroup[];
  /** Quá hạn ≥ mốc cuối thì vào báo cáo tuần của trường (BR-27). */
  weeklyReport: boolean;
  daysOverdue: number;
}

/**
 * Mức cảnh báo cho một việc có hạn `dueOn` vào ngày `today` (BR-27, D6). Hàm thuần.
 * - Từ D-remindBefore đến trước D: remind, gửi Đầu mối 5S.
 * - Từ D đến trước D+esc[0]: warning, gửi Đầu mối 5S + người phụ trách khu vực (D6: chưa gửi Trưởng đơn vị).
 * - Từ D+esc[0]: escalated, gửi thêm Trưởng đơn vị + Ban Điều phối; từ D+esc[last]: vào báo cáo tuần.
 * Trả null khi chưa tới mốc nhắc.
 */
export function escalationFor(
  dueOn: string,
  today: string,
  cfg: { remindBeforeDays: number; escalateAfterDays: number[] },
): EscalationStage | null {
  const overdue = diffDaysISO(dueOn, today);
  const esc = [...cfg.escalateAfterDays].sort((a, b) => a - b);
  const first = esc[0] ?? 3;
  const last = esc[esc.length - 1] ?? first;
  if (overdue < -cfg.remindBeforeDays) return null;
  if (overdue < 0) return { level: "remind", stage: "remind", recipients: ["unit_focal"], weeklyReport: false, daysOverdue: overdue };
  if (overdue < first)
    return { level: "warning", stage: "warning", recipients: ["unit_focal", "responsible"], weeklyReport: false, daysOverdue: overdue };
  // Mốc leo thang cao nhất đã qua.
  const reached = esc.filter((d) => overdue >= d).pop() ?? first;
  return {
    level: "escalated",
    stage: `esc${reached}`,
    recipients: ["unit_focal", "responsible", "unit_head", "coordinator"],
    weeklyReport: overdue >= last,
    daysOverdue: overdue,
  };
}

/** Khóa chống trùng: type:subject:stage:hạn (BR-30). Đổi hạn thì sinh cảnh báo mới. */
export function dedupeKey(type: string, subjectId: string, stage: string, due: string | null) {
  return `${type}:${subjectId}:${stage}:${due ?? "none"}`;
}
