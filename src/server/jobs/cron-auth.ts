import { timingSafeEqual } from "node:crypto";

/** Kiểm tra header Authorization: Bearer ${CRON_SECRET} (so sánh hằng thời gian). */
export function isAuthorizedCron(authHeader: string | null, secret: string | undefined): boolean {
  if (!secret || !authHeader) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const got = Buffer.from(authHeader);
  if (expected.length !== got.length) return false;
  return timingSafeEqual(expected, got);
}
