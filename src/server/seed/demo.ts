import type { DbOrTx } from "@/server/db";
import { createUserWithPassword } from "@/server/services/user-accounts";

export const DEMO_PASSWORD = "password";

/** DỮ LIỆU MẪU (APP_DEMO=true). P00: chỉ tài khoản quản trị mẫu; các giai đoạn sau bổ sung. */
export async function seedDemo(conn: DbOrTx): Promise<void> {
  await createUserWithPassword(conn, {
    email: "admin@demo.local",
    name: "Quản trị (mẫu)",
    password: DEMO_PASSWORD,
    mustChangePassword: true,
    isDemo: true,
  });
}
