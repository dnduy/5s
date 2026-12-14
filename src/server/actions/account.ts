"use server";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { ActionResult } from "@/lib/errors";
import { auth } from "@/server/auth";
import { requireActor } from "@/server/authz/actor";
import { auditLog } from "@/server/audit/audit-logger";
import { db } from "@/server/db";
import { user } from "@/server/db/schema";

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Nhập mật khẩu hiện tại."),
    newPassword: z.string().min(8, "Mật khẩu mới tối thiểu 8 ký tự."),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, { message: "Mật khẩu nhập lại không khớp.", path: ["confirm"] })
  .refine((v) => v.newPassword !== v.currentPassword, {
    message: "Mật khẩu mới phải khác mật khẩu hiện tại.",
    path: ["newPassword"],
  });

export async function changePasswordAction(input: unknown): Promise<ActionResult> {
  const actor = await requireActor();
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." };
  try {
    await auth.api.changePassword({
      body: {
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
        revokeOtherSessions: true,
      },
      headers: await headers(),
    });
  } catch {
    return { ok: false, error: "Mật khẩu hiện tại không đúng." };
  }
  await db.transaction(async (tx) => {
    await tx.update(user).set({ mustChangePassword: false }).where(eq(user.id, actor.id));
    await auditLog(tx, { userId: actor.id, action: "update", type: "user_password", id: actor.id });
  });
  return { ok: true, data: undefined };
}
