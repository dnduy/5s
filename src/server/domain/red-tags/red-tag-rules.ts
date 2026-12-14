import { addDaysISO } from "@/lib/dates";

export type RedTagStatus = "tagged" | "pending_decision" | "keep" | "relocate" | "disposed";
export type RedTagDecision = "keep" | "relocate" | "dispose";
export type RedTagEvent = "hold" | RedTagDecision;

const DECIDED: Record<RedTagDecision, RedTagStatus> = { keep: "keep", relocate: "relocate", dispose: "disposed" };

/** BR-25: tagged → pending_decision → keep | relocate | disposed. Quyết định được từ cả hai trạng thái mở. */
export function nextRedTagStatus(from: RedTagStatus, ev: RedTagEvent): RedTagStatus | null {
  if (ev === "hold") return from === "tagged" ? "pending_decision" : null;
  return isOpenRedTag(from) ? DECIDED[ev] : null;
}

export function isOpenRedTag(s: RedTagStatus) {
  return s === "tagged" || s === "pending_decision";
}

/** Hạn xem xét; null khi chưa chốt red_tag_review_days (D2). */
export function redTagReviewDue(taggedOn: string, reviewDays: number | null): string | null {
  return reviewDays === null ? null : addDaysISO(taggedOn, reviewDays);
}

/** BR-25/BR-26: cờ tồn đọng. Chưa chốt hạn (null) thì không bao giờ tồn đọng. */
export function isRedTagBacklog(t: { status: RedTagStatus; taggedOn: string }, reviewDays: number | null, today: string): boolean {
  const due = redTagReviewDue(t.taggedOn, reviewDays);
  return due !== null && isOpenRedTag(t.status) && due < today;
}
