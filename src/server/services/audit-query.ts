import { and, desc, eq, gte, lt, type SQL } from "drizzle-orm";
import { addDaysISO } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { auditLogs, user } from "@/server/db/schema";
import type { Actor } from "@/server/authz/actor";
import { assertCan } from "@/server/authz/authorize";
import { AUDIT_ACTIONS, type AuditAction } from "@/lib/labels";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

export interface AuditFilters {
  type?: string;
  userId?: string;
  action?: string;
  from?: string;
  to?: string;
  objectId?: string;
  page?: number;
}

export const AUDIT_PAGE_SIZE = 50;

/** Ngày (YYYY-MM-DD, giờ Việt Nam) → mốc thời gian UTC đầu ngày. */
function vnDayStart(day: string): Date {
  return new Date(`${day}T00:00:00+07:00`);
}

/** Tra cứu audit (BR-35: chỉ admin và Ban Điều phối). */
export async function listAudit(conn: DbOrTx, actor: ActorLike, f: AuditFilters = {}) {
  assertCan(actor, "audit.view");
  const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const isUuid = (s?: string) => !!s && /^[0-9a-f-]{36}$/i.test(s);
  const conds: (SQL | undefined)[] = [
    f.type ? eq(auditLogs.auditableType, f.type) : undefined,
    isUuid(f.userId) ? eq(auditLogs.userId, f.userId!) : undefined,
    f.action && (AUDIT_ACTIONS as readonly string[]).includes(f.action)
      ? eq(auditLogs.action, f.action as AuditAction)
      : undefined,
    isDate(f.from) ? gte(auditLogs.createdAt, vnDayStart(f.from!)) : undefined,
    isDate(f.to) ? lt(auditLogs.createdAt, vnDayStart(addDaysISO(f.to!, 1))) : undefined,
    isUuid(f.objectId) ? eq(auditLogs.auditableId, f.objectId!) : undefined,
  ];
  const page = Math.max(1, f.page ?? 1);
  const where = and(...conds);
  const rows = await conn
    .select({
      id: auditLogs.id,
      createdAt: auditLogs.createdAt,
      action: auditLogs.action,
      type: auditLogs.auditableType,
      objectId: auditLogs.auditableId,
      before: auditLogs.before,
      after: auditLogs.after,
      ip: auditLogs.ip,
      userId: auditLogs.userId,
      userName: user.name,
    })
    .from(auditLogs)
    .leftJoin(user, eq(user.id, auditLogs.userId))
    .where(where)
    .orderBy(desc(auditLogs.createdAt))
    .limit(AUDIT_PAGE_SIZE + 1)
    .offset((page - 1) * AUDIT_PAGE_SIZE);
  const types = await conn
    .selectDistinct({ type: auditLogs.auditableType })
    .from(auditLogs)
    .orderBy(auditLogs.auditableType);
  return {
    rows: rows.slice(0, AUDIT_PAGE_SIZE),
    hasMore: rows.length > AUDIT_PAGE_SIZE,
    page,
    types: types.map((t) => t.type),
  };
}

export const AUDIT_TYPE_LABELS: Record<string, string> = {
  user: "Người dùng",
  user_password: "Mật khẩu",
  session: "Phiên đăng nhập",
  unit: "Đơn vị",
  area: "Khu vực",
  area_assignment: "Người phụ trách khu vực",
  setting: "Tham số",
  criteria_set: "Bộ tiêu chí",
  criterion: "Tiêu chí",
};
