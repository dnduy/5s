import type { DbOrTx } from "@/server/db";

/**
 * Sự kiện domain (docs/02 mục 11). Dispatcher đồng bộ: handler chạy trong cùng transaction
 * với thao tác gốc, lỗi ở handler làm rollback cả thao tác. Không dùng hàng đợi.
 */
export interface DomainEvents {
  CycleOpened: { cycleId: string; actorId: string };
  UnitPlanSubmitted: { planId: string; actorId: string };
  UnitPlanDecided: { planId: string; actorId: string; decision: "approved" | "returned" };
  /** Mỗi lần lưu một dòng chấm (P06 dùng cho cảnh báo an toàn BR-29.5). */
  AssessmentItemScored: { assessmentId: string; itemId: string; actorId: string };
  SelfAssessmentConfirmed: { assessmentId: string; actorId: string };
  SelfAssessmentSubmitted: { assessmentId: string; actorId: string };
  SelfAssessmentReturned: { assessmentId: string; actorId: string };
  /** P06 dùng để sinh việc khắc phục (BR-18). */
  SelfAssessmentApproved: { assessmentId: string; actorId: string };
  InspectionAssigned: { assessmentId: string; actorId: string };
  /** P06 dùng để sinh việc khắc phục từ kết quả kiểm tra (BR-18). */
  InspectionPublished: { assessmentId: string; actorId: string };
  InspectionFeedbackSubmitted: { assessmentId: string; actorId: string };
  /** P08: đóng kỳ (BR-33). Báo kết quả cho đơn vị; P11 dùng để huấn luyện lại dự báo. */
  CycleClosed: { cycleId: string; actorId: string };
}
export type EventName = keyof DomainEvents;
type Handler<E extends EventName> = (tx: DbOrTx, payload: DomainEvents[E]) => Promise<void>;

const handlers: { [E in EventName]?: Handler<E>[] } = {};

export function on<E extends EventName>(event: E, handler: Handler<E>): void {
  const list = (handlers[event] ??= []) as Handler<E>[];
  if (!list.includes(handler)) list.push(handler);
}

export async function emit<E extends EventName>(tx: DbOrTx, event: E, payload: DomainEvents[E]): Promise<void> {
  for (const h of (handlers[event] ?? []) as Handler<E>[]) await h(tx, payload);
}
