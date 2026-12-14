import { cache } from "react";
import { eq } from "drizzle-orm";
import { db, type DbOrTx } from "@/server/db";
import { settings } from "@/server/db/schema";
import { SETTING_DEFAULTS, type SettingKey, type SettingValue } from "./defaults";

/** Đọc tham số, trả mặc định của docs/09 khi chưa có dòng trong bảng settings. */
export async function readSetting<K extends SettingKey>(key: K, conn: DbOrTx = db): Promise<SettingValue<K>> {
  const row = await conn.query.settings.findFirst({ where: eq(settings.key, key) });
  if (!row) return SETTING_DEFAULTS[key] as SettingValue<K>;
  return row.value as SettingValue<K>;
}

const cachedAll = cache(async () => {
  const rows = await db.select().from(settings);
  return new Map(rows.map((r) => [r.key, r.value]));
});

/** Có cache theo request (React.cache) khi gọi trong server component/action. */
export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const all = await cachedAll();
  if (!all.has(key)) return SETTING_DEFAULTS[key] as SettingValue<K>;
  return all.get(key) as SettingValue<K>;
}
