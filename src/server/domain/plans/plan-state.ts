import type { PlanStatus } from "@/lib/labels";

/** Chuyển trạng thái kế hoạch đơn vị (Quy trình 2). */
export type PlanAction = "submit" | "approve" | "return";

const TRANSITIONS: Record<PlanAction, { from: PlanStatus[]; to: PlanStatus }> = {
  submit: { from: ["draft", "returned"], to: "submitted" },
  approve: { from: ["submitted"], to: "approved" },
  return: { from: ["submitted"], to: "returned" },
};

export function nextPlanStatus(current: PlanStatus, action: PlanAction): PlanStatus | null {
  const t = TRANSITIONS[action];
  return t.from.includes(current) ? t.to : null;
}

/** Kế hoạch chỉ sửa được khi đang lập hoặc bị trả lại. */
export function planEditable(status: PlanStatus): boolean {
  return status === "draft" || status === "returned";
}
