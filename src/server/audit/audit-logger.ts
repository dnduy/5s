import type { AuditAction } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import { auditLogs } from "@/server/db/schema";

export interface AuditEntry {
  userId: string | null;
  action: AuditAction;
  type: string;
  id?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
}

/** Ghi audit trong cùng transaction với thao tác gốc (BR-35). */
export async function auditLog(tx: DbOrTx, e: AuditEntry): Promise<void> {
  await tx.insert(auditLogs).values({
    userId: e.userId,
    action: e.action,
    auditableType: e.type,
    auditableId: e.id ?? null,
    before: e.before === undefined ? null : (JSON.parse(JSON.stringify(e.before)) as unknown),
    after: e.after === undefined ? null : (JSON.parse(JSON.stringify(e.after)) as unknown),
    ip: e.ip ?? null,
    userAgent: e.userAgent ?? null,
  });
}
