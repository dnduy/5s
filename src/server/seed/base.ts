import type { DbOrTx } from "@/server/db";
import { settings } from "@/server/db/schema";
import { SETTING_DEFAULTS, SETTING_KEYS } from "@/server/settings/defaults";
import { seedGuideSkeleton } from "./guides";
import { seedOrg, seedRbac } from "./org";
import { seedCourseSkeleton } from "./training";

/** Nạp tham số mặc định (docs/09 mục 6). Idempotent: không ghi đè giá trị đã chỉnh. */
export async function seedSettings(conn: DbOrTx): Promise<void> {
  for (const key of SETTING_KEYS) {
    await conn
      .insert(settings)
      .values({ key, value: SETTING_DEFAULTS[key] as unknown as object })
      .onConflictDoNothing({ target: settings.key });
  }
}

/** Dữ liệu cấu hình thật, chạy được ở production. Các giai đoạn sau bổ sung vào đây. */
export async function seedBase(conn: DbOrTx): Promise<void> {
  await seedSettings(conn);
  await seedRbac(conn);
  await seedOrg(conn);
  await seedGuideSkeleton(conn);
  await seedCourseSkeleton(conn);
}
