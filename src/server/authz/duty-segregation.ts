import { and, eq } from "drizzle-orm";
import { ForbiddenError } from "@/lib/errors";
import type { DbOrTx } from "@/server/db";
import { assessments } from "@/server/db/schema";

/**
 * BR-23 tách quyền: trong cùng chu kỳ và cùng khu vực, một tài khoản chỉ giữ một trong ba việc:
 * chấm phiếu kiểm tra, duyệt phiếu tự đánh giá, đóng việc khắc phục (đóng việc bổ sung ở P06).
 * Gọi ở service (lớp 2) và khi tính quyền hiển thị trên trang (lớp 1).
 */
export type Duty = "score" | "review" | "close";

const DONE: Record<Duty, string> = { score: "chấm", review: "duyệt", close: "đóng việc khắc phục ở" };
const ACTION: Record<Duty, string> = {
  score: "chấm kiểm tra",
  review: "duyệt phiếu tự đánh giá",
  close: "đóng việc khắc phục",
};

type CloseChecker = (conn: DbOrTx, userId: string, areaId: string, cycleId: string) => Promise<boolean>;
let closeChecker: CloseChecker | null = null;
/** P06 đăng ký hàm kiểm tra "đã đóng việc khắc phục" để tránh phụ thuộc vòng. */
export function registerCloseDutyChecker(fn: CloseChecker) {
  closeChecker = fn;
}

async function hasScored(conn: DbOrTx, userId: string, areaId: string, cycleId: string) {
  const row = await conn.query.assessments.findFirst({
    columns: { id: true },
    where: and(
      eq(assessments.kind, "inspection"),
      eq(assessments.cycleId, cycleId),
      eq(assessments.areaId, areaId),
      eq(assessments.assessorId, userId),
    ),
  });
  return !!row;
}

async function hasReviewed(conn: DbOrTx, userId: string, areaId: string, cycleId: string) {
  const row = await conn.query.assessments.findFirst({
    columns: { id: true },
    where: and(
      eq(assessments.kind, "self"),
      eq(assessments.cycleId, cycleId),
      eq(assessments.areaId, areaId),
      eq(assessments.reviewedBy, userId),
    ),
  });
  return !!row;
}

/** Việc đã làm xung đột với việc định làm, hoặc null nếu không xung đột. */
export async function dutyConflict(
  conn: DbOrTx,
  userId: string,
  areaId: string,
  cycleId: string,
  duty: Duty,
): Promise<Duty | null> {
  if (duty !== "score" && (await hasScored(conn, userId, areaId, cycleId))) return "score";
  if (duty !== "review" && (await hasReviewed(conn, userId, areaId, cycleId))) return "review";
  if (duty !== "close" && closeChecker && (await closeChecker(conn, userId, areaId, cycleId))) return "close";
  return null;
}

export function dutyMessage(done: Duty, wanted: Duty): string {
  return `Bạn đã ${DONE[done]} khu vực này trong kỳ, không thể ${ACTION[wanted]} để bảo đảm tách quyền.`;
}

export async function assertDutySegregation(
  conn: DbOrTx,
  actor: { id: string },
  areaId: string,
  cycleId: string,
  duty: Duty,
): Promise<void> {
  const done = await dutyConflict(conn, actor.id, areaId, cycleId, duty);
  if (done) throw new ForbiddenError(dutyMessage(done, duty));
}
