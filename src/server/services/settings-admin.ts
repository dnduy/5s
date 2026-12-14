import { eq } from "drizzle-orm";
import { ValidationError } from "@/lib/errors";
import type { DbOrTx } from "@/server/db";
import { settings } from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import type { Actor } from "@/server/authz/actor";
import { assertCan } from "@/server/authz/authorize";
import { SETTING_DEFAULTS, SETTING_KEYS, type SettingKey } from "@/server/settings/defaults";
import { SETTING_INPUT, SETTING_SCHEMAS } from "@/server/settings/schemas";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

export async function listSettings(conn: DbOrTx, actor: ActorLike) {
  assertCan(actor, "settings.manage");
  const rows = new Map((await conn.select().from(settings)).map((r) => [r.key, r]));
  return SETTING_KEYS.map((key) => {
    const r = rows.get(key);
    return { key, value: r ? r.value : SETTING_DEFAULTS[key], updatedAt: r?.updatedAt ?? null, isDefault: !r };
  });
}

/** Chuyển chuỗi nhập từ form thành giá trị thô trước khi kiểm tra bằng zod. */
export function parseSettingInput(key: SettingKey, raw: string): unknown {
  const kind = SETTING_INPUT[key];
  const s = raw.trim();
  if (kind === "nullable-number") return s === "" ? null : s;
  if (kind === "json") {
    try {
      return JSON.parse(s);
    } catch {
      throw new ValidationError("Giá trị phải đúng định dạng JSON, ví dụ như giá trị mặc định.");
    }
  }
  return s;
}

/** Đổi tham số; ghi audit setting_change với giá trị trước và sau (BR-34). */
export async function updateSetting(tx: DbOrTx, actor: ActorLike, key: string, raw: unknown) {
  assertCan(actor, "settings.manage");
  if (!(SETTING_KEYS as string[]).includes(key)) throw new ValidationError("Tham số không tồn tại.");
  const k = key as SettingKey;
  const parsed = SETTING_SCHEMAS[k].safeParse(raw);
  if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Giá trị không hợp lệ.");
  const existing = await tx.query.settings.findFirst({ where: eq(settings.key, k) });
  const before = existing ? existing.value : SETTING_DEFAULTS[k];
  const value = parsed.data as object | null;
  if (JSON.stringify(before) === JSON.stringify(value)) return { changed: false };
  if (existing) await tx.update(settings).set({ value, updatedBy: actor.id }).where(eq(settings.key, k));
  else await tx.insert(settings).values({ key: k, value, updatedBy: actor.id });
  await auditLog(tx, {
    userId: actor.id,
    action: "setting_change",
    type: "setting",
    id: existing?.id ?? null,
    before: { key: k, value: before },
    after: { key: k, value },
  });
  return { changed: true };
}
