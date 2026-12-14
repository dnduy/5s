// Máy trạng thái việc khắc phục (BR-20). "Quá hạn" là cờ, không phải trạng thái.
export type CorrectiveStatus = "new" | "in_progress" | "pending_verification" | "rework" | "closed";
export type CorrectiveEvent = "progress" | "submit" | "close" | "rework";

const T: Record<CorrectiveEvent, Partial<Record<CorrectiveStatus, CorrectiveStatus>>> = {
  progress: { new: "in_progress", in_progress: "in_progress", rework: "in_progress" },
  submit: { new: "pending_verification", in_progress: "pending_verification", rework: "pending_verification" },
  close: { pending_verification: "closed" },
  rework: { pending_verification: "rework" },
};

export function nextCorrectiveStatus(from: CorrectiveStatus, ev: CorrectiveEvent): CorrectiveStatus | null {
  return T[ev][from] ?? null;
}

export function isOpenCorrective(s: CorrectiveStatus) {
  return s !== "closed";
}

/** Quá hạn: còn mở, có hạn và hạn trước hôm nay (đang chờ phúc tra thì không tính quá hạn). */
export function isOverdue(c: { status: CorrectiveStatus; dueOn: string | null }, today: string) {
  return c.status !== "closed" && c.status !== "pending_verification" && !!c.dueOn && c.dueOn < today;
}
