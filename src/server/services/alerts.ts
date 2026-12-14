import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { NotFoundError } from "@/lib/errors";
import type { AlertLevel, AlertType } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import { alertRecipients, alerts, areas, notificationPreferences, units } from "@/server/db/schema";
import type { Actor } from "@/server/authz/actor";
import { scopeOf } from "@/server/authz/authorize";
import { dedupeKey } from "@/server/domain/alerts/escalation-rules";
import { notifyInApp } from "@/server/notify/notify";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

export interface RaiseAlertInput {
  type: AlertType;
  level: AlertLevel;
  /** Mốc trong dedupe_key (remind, warning, esc3, now...). */
  stage: string;
  subjectType: string;
  subjectId: string;
  unitId?: string | null;
  areaId?: string | null;
  message: string;
  dueReferenceOn?: string | null;
  recipients: string[];
  link: string;
  isDemo?: boolean;
}

/**
 * Phát cảnh báo idempotent (BR-30): trùng dedupe_key thì không làm gì.
 * Trả về id cảnh báo mới, hoặc null nếu đã có.
 */
export async function raiseAlert(tx: DbOrTx, a: RaiseAlertInput): Promise<string | null> {
  const key = dedupeKey(a.type, a.subjectId, a.stage, a.dueReferenceOn ?? null);
  const [row] = await tx
    .insert(alerts)
    .values({
      type: a.type,
      level: a.level,
      subjectType: a.subjectType,
      subjectId: a.subjectId,
      unitId: a.unitId ?? null,
      areaId: a.areaId ?? null,
      message: a.message,
      dueReferenceOn: a.dueReferenceOn ?? null,
      escalatedAt: a.level === "escalated" ? new Date() : null,
      dedupeKey: key,
      isDemo: a.isDemo ?? false,
    })
    .onConflictDoNothing({ target: alerts.dedupeKey })
    .returning({ id: alerts.id });
  if (!row) return null;
  const ids = [...new Set(a.recipients.filter(Boolean))];
  if (ids.length) {
    await tx.insert(alertRecipients).values(ids.map((userId) => ({ alertId: row.id, userId, notifiedChannels: ["in_app"] })));
    await notifyInApp(tx, ids, { type: `alert_${a.type}`, title: a.message, link: a.link });
  }
  return row.id;
}

/** Đóng mọi cảnh báo đang mở của một đối tượng (việc đã đóng, đã gửi xác nhận, phiếu đã nộp...). */
export async function resolveAlertsFor(tx: DbOrTx, subjectType: string, subjectId: string) {
  await tx
    .update(alerts)
    .set({ status: "resolved", resolvedAt: new Date() })
    .where(and(eq(alerts.subjectType, subjectType), eq(alerts.subjectId, subjectId), eq(alerts.status, "open")));
}

export const alertFilterSchema = z.object({
  view: z.enum(["unread", "mine", "school"]).optional().default("unread"),
  level: z.enum(["remind", "warning", "escalated"]).optional().or(z.literal("").transform(() => undefined)),
});

/** Xem toàn trường: người có phạm vi toàn trường ở bảng điều khiển hoặc đóng việc khắc phục. */
export function canSeeSchoolAlerts(actor: ActorLike) {
  return scopeOf(actor, "dashboard.school") === "global" || scopeOf(actor, "corrective.verify_close") === "global";
}

/** Trung tâm cảnh báo: cảnh báo gửi tới mình, hoặc toàn trường với Ban Điều phối / Lãnh đạo. */
export async function listAlerts(conn: DbOrTx, actor: ActorLike, input: unknown = {}) {
  const f = alertFilterSchema.parse(input);
  const school = f.view === "school" && canSeeSchoolAlerts(actor);
  const base = conn
    .select({
      id: alerts.id,
      type: alerts.type,
      level: alerts.level,
      status: alerts.status,
      message: alerts.message,
      subjectType: alerts.subjectType,
      subjectId: alerts.subjectId,
      dueReferenceOn: alerts.dueReferenceOn,
      createdAt: alerts.createdAt,
      unitName: units.name,
      areaName: areas.name,
      readAt: alertRecipients.readAt,
      recipientId: alertRecipients.id,
    })
    .from(alerts)
    .leftJoin(units, eq(units.id, alerts.unitId))
    .leftJoin(areas, eq(areas.id, alerts.areaId));
  const rows = school
    ? await base
        .leftJoin(alertRecipients, and(eq(alertRecipients.alertId, alerts.id), eq(alertRecipients.userId, actor.id)))
        .where(and(eq(alerts.status, "open"), f.level ? eq(alerts.level, f.level) : undefined))
        .orderBy(desc(alerts.createdAt))
        .limit(300)
    : await base
        .innerJoin(alertRecipients, and(eq(alertRecipients.alertId, alerts.id), eq(alertRecipients.userId, actor.id)))
        .where(
          and(
            f.view === "unread" ? isNull(alertRecipients.readAt) : undefined,
            f.level ? eq(alerts.level, f.level) : undefined,
          ),
        )
        .orderBy(desc(alerts.createdAt))
        .limit(300);
  const levelRank: Record<AlertLevel, number> = { escalated: 0, warning: 1, remind: 2 };
  rows.sort((a, b) => levelRank[a.level] - levelRank[b.level] || +b.createdAt - +a.createdAt);
  // Chưa ai trong danh sách người nhận bấm "Đã đọc" thì vẫn tính là chưa xử lý (BR-28).
  const ids = rows.map((r) => r.id);
  const unacked = ids.length
    ? await conn
        .select({ id: alertRecipients.alertId, n: count() })
        .from(alertRecipients)
        .where(and(inArray(alertRecipients.alertId, ids), isNull(alertRecipients.readAt)))
        .groupBy(alertRecipients.alertId)
    : [];
  const unackedMap = new Map(unacked.map((u) => [u.id, u.n]));
  return {
    school,
    canSchool: canSeeSchoolAlerts(actor),
    filter: f,
    rows: rows.map((r) => ({ ...r, link: alertLink(r.subjectType, r.subjectId), unacked: unackedMap.get(r.id) ?? 0 })),
  };
}

export function alertLink(subjectType: string, subjectId: string) {
  switch (subjectType) {
    case "corrective_action":
      return `/corrective/${subjectId}`;
    case "assessment_item":
      return `/alerts`;
    case "assessment":
      return `/inspections/${subjectId}`;
    case "cycle_unit":
      return `/self-assessments`;
    case "red_tag":
      return `/red-tags/${subjectId}`;
    case "enrollment":
      return `/training`;
    case "area":
      return `/`;
    default:
      return "/alerts";
  }
}

/** Bấm "Đã đọc" (BR-28). Chỉ người nhận mới xác nhận được. */
export async function markAlertRead(tx: DbOrTx, actor: ActorLike, alertId: string) {
  if (!z.uuid().safeParse(alertId).success) throw new NotFoundError("Không tìm thấy cảnh báo.");
  const res = await tx
    .update(alertRecipients)
    .set({ readAt: new Date() })
    .where(and(eq(alertRecipients.alertId, alertId), eq(alertRecipients.userId, actor.id), isNull(alertRecipients.readAt)))
    .returning({ id: alertRecipients.id });
  if (res.length === 0) {
    const mine = await tx.query.alertRecipients.findFirst({
      where: and(eq(alertRecipients.alertId, alertId), eq(alertRecipients.userId, actor.id)),
      columns: { id: true },
    });
    if (!mine) throw new NotFoundError("Cảnh báo này không gửi tới bạn.");
  }
}

export async function markAllAlertsRead(tx: DbOrTx, actor: ActorLike) {
  await tx
    .update(alertRecipients)
    .set({ readAt: new Date() })
    .where(and(eq(alertRecipients.userId, actor.id), isNull(alertRecipients.readAt)));
}

export async function unreadAlertCount(conn: DbOrTx, userId: string) {
  const [r] = await conn
    .select({ n: count() })
    .from(alertRecipients)
    .innerJoin(alerts, eq(alerts.id, alertRecipients.alertId))
    .where(and(eq(alertRecipients.userId, userId), isNull(alertRecipients.readAt), eq(alerts.status, "open")));
  return r?.n ?? 0;
}

export async function emailEnabled(conn: DbOrTx, userId: string) {
  const p = await conn.query.notificationPreferences.findFirst({ where: eq(notificationPreferences.userId, userId) });
  return p?.emailEnabled ?? true;
}

export async function setEmailEnabled(tx: DbOrTx, actor: ActorLike, enabled: boolean) {
  await tx
    .insert(notificationPreferences)
    .values({ userId: actor.id, emailEnabled: enabled })
    .onConflictDoUpdate({ target: notificationPreferences.userId, set: { emailEnabled: enabled, updatedAt: sql`now()` } });
}
