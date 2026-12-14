import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import type { DbOrTx } from "@/server/db";
import { account, user } from "@/server/db/schema";

export interface NewAccount {
  email: string;
  name: string;
  password: string;
  mustChangePassword?: boolean;
  unitId?: string | null;
  phone?: string | null;
  isDemo?: boolean;
}

/** Tạo người dùng + tài khoản mật khẩu (Better Auth credential). Idempotent theo email. */
export async function createUserWithPassword(conn: DbOrTx, a: NewAccount): Promise<{ id: string; created: boolean }> {
  const email = a.email.trim().toLowerCase();
  const existing = await conn.query.user.findFirst({ where: eq(user.email, email) });
  if (existing) return { id: existing.id, created: false };
  const [u] = await conn
    .insert(user)
    .values({
      email,
      name: a.name,
      emailVerified: true,
      mustChangePassword: a.mustChangePassword ?? true,
      unitId: a.unitId ?? null,
      phone: a.phone ?? null,
      isDemo: a.isDemo ?? false,
    })
    .returning({ id: user.id });
  if (!u) throw new Error("Không tạo được người dùng");
  await conn.insert(account).values({
    accountId: u.id,
    providerId: "credential",
    userId: u.id,
    password: await hashPassword(a.password),
  });
  return { id: u.id, created: true };
}

/** Đặt lại mật khẩu (quản trị) và bắt đổi ở lần đăng nhập sau. */
export async function setPasswordHash(conn: DbOrTx, userId: string, password: string, mustChange: boolean) {
  await conn
    .update(account)
    .set({ password: await hashPassword(password) })
    .where(eq(account.userId, userId));
  await conn.update(user).set({ mustChangePassword: mustChange }).where(eq(user.id, userId));
}
