import { and, eq, gte, inArray, isNull, like, or } from "drizzle-orm";
import { logger } from "@/lib/logger";
import { db, type DbOrTx } from "@/server/db";
import { notificationPreferences, notifications, user } from "@/server/db/schema";
import { getZaloNotifier } from "./zalo";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export type EmailSender = (m: EmailMessage) => Promise<void>;

/** Gửi qua Resend (fetch). Không có RESEND_API_KEY / MAIL_FROM thì không gửi. */
export const resendSender: EmailSender = async (m) => {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!key || !from) return;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}`);
};

export function emailConfigured() {
  return !!process.env.RESEND_API_KEY && !!process.env.MAIL_FROM;
}

/**
 * Loại thông báo gửi kèm email (kênh bổ trợ, BR-31): cảnh báo, nhắc hạn, việc khắc phục mới,
 * kết quả chấm mới và các bước khắc phục quan trọng.
 */
export const EMAIL_PREFIXES = [
  "alert_",
  "deadline_",
  "corrective_created",
  "corrective_rework",
  "corrective_assigned",
  "inspection_published",
  "self_approved",
  "self_returned",
  "weekly_report",
];

/**
 * Gửi email cho thông báo in-app chưa gửi (sau khi transaction đã commit). Lỗi email chỉ ghi log,
 * không ảnh hưởng nghiệp vụ (BR-31). Người dùng tắt email trong tùy chọn thì bỏ qua.
 */
export async function dispatchPendingEmails(opts: { conn?: DbOrTx; sender?: EmailSender; force?: boolean; now?: Date } = {}) {
  const conn = opts.conn ?? db;
  const sender = opts.sender ?? resendSender;
  if (!opts.force && !emailConfigured()) return { sent: 0 };
  const since = new Date((opts.now ?? new Date()).getTime() - 2 * 86_400_000);
  const rows = await conn
    .select({ id: notifications.id, userId: notifications.userId, title: notifications.title, body: notifications.body, link: notifications.link, type: notifications.type, email: user.email })
    .from(notifications)
    .innerJoin(user, eq(user.id, notifications.userId))
    .leftJoin(notificationPreferences, eq(notificationPreferences.userId, notifications.userId))
    .where(
      and(
        isNull(notifications.emailSentAt),
        gte(notifications.createdAt, since),
        eq(user.isActive, true),
        or(isNull(notificationPreferences.emailEnabled), eq(notificationPreferences.emailEnabled, true)),
        or(...EMAIL_PREFIXES.map((p) => like(notifications.type, `${p}%`))),
      ),
    )
    .limit(200);
  const base = process.env.BETTER_AUTH_URL ?? "";
  const done: string[] = [];
  for (const r of rows) {
    try {
      await sender({ to: r.email, subject: `[5S HUEIC] ${r.title}`, text: [r.body, r.link ? `${base}${r.link}` : null].filter(Boolean).join("\n\n") });
      done.push(r.id);
    } catch (e) {
      logger.warn("email_failed", { notificationId: r.id, err: e instanceof Error ? e.message : String(e) });
    }
    const zalo = getZaloNotifier();
    if (zalo.enabled) await zalo.send(r.userId, { type: r.type, title: r.title, body: r.body, link: r.link }).catch(() => undefined);
  }
  if (done.length) await conn.update(notifications).set({ emailSentAt: new Date() }).where(inArray(notifications.id, done));
  return { sent: done.length };
}

/** Gọi sau khi thao tác đã commit; không chờ, không ném lỗi. */
export function afterCommitEmails() {
  if (!emailConfigured()) return;
  void dispatchPendingEmails().catch((e) => logger.warn("email_dispatch_failed", { err: e instanceof Error ? e.message : String(e) }));
}
