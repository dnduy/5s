import type { SelfAssessmentStatus } from "@/lib/labels";

export type SelfAssessmentAction = "confirm" | "submit" | "approve" | "return" | "reopen";

/** BR-10. Phiếu đơn vị sửa được khi đang chấm hoặc bị trả lại. */
export function selfAssessmentEditable(s: SelfAssessmentStatus): boolean {
  return s === "draft" || s === "returned";
}

/**
 * Bước chuyển hợp lệ (BR-10). `submit` đi thẳng tới `pending_review` vì `submitted`
 * chỉ là trạng thái trung gian tự động. Chuyển trái phép trả null.
 */
export function nextSelfAssessmentStatus(
  current: SelfAssessmentStatus,
  action: SelfAssessmentAction,
): SelfAssessmentStatus | null {
  switch (action) {
    case "confirm":
      return current === "draft" || current === "returned" ? current : null;
    case "reopen":
      return current === "returned" ? "draft" : null;
    case "submit":
      return current === "draft" ? "pending_review" : null;
    case "approve":
    case "return":
      if (current !== "pending_review") return null;
      return action === "approve" ? "approved" : "returned";
  }
}
