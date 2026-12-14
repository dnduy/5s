import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditLogs, settings, user } from "@/server/db/schema";
import { recordFailedLogin } from "@/server/services/login-guard";
import { updateUser } from "@/server/services/users";
import { inRollback, makeActor } from "./helpers";

describe("P12: khóa tài khoản sau nhiều lần đăng nhập sai", () => {
  it("khóa đúng ở lần thứ login_max_failed, ghi audit, mở khóa thì đặt lại bộ đếm", async () => {
    await inRollback(async (tx) => {
      const member = await makeActor(tx, ["member"], "K-NHIET", "Người thử khóa");
      const admin = await makeActor(tx, ["admin"]);
      const [u] = await tx.select().from(user).where(eq(user.id, member.id));
      await tx
        .insert(settings)
        .values({ key: "login_max_failed", value: 3 })
        .onConflictDoUpdate({ target: settings.key, set: { value: 3 } });

      expect(await recordFailedLogin(u!.email.toUpperCase(), {}, tx)).toEqual({ count: 1, locked: false });
      expect(await recordFailedLogin(u!.email, {}, tx)).toEqual({ count: 2, locked: false });
      expect(await recordFailedLogin(u!.email, { ip: "10.0.0.1" }, tx)).toEqual({ count: 3, locked: true });

      const [after] = await tx.select().from(user).where(eq(user.id, member.id));
      expect(after!.isActive).toBe(false);
      const logs = await tx
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.auditableId, member.id), eq(auditLogs.action, "lock")));
      expect(logs).toHaveLength(1);
      expect(logs[0]!.ip).toBe("10.0.0.1");

      // Thêm lần sai nữa không ghi audit khóa lần hai.
      expect((await recordFailedLogin(u!.email, {}, tx))!.locked).toBe(true);
      expect(
        await tx
          .select()
          .from(auditLogs)
          .where(and(eq(auditLogs.auditableId, member.id), eq(auditLogs.action, "lock"))),
      ).toHaveLength(1);

      await updateUser(tx, admin, member.id, {
        name: after!.name,
        unitId: after!.unitId ?? undefined,
        phone: after!.phone ?? "",
        isActive: true,
      });
      const [reopened] = await tx.select().from(user).where(eq(user.id, member.id));
      expect(reopened!.isActive).toBe(true);
      expect(reopened!.failedLoginCount).toBe(0);
    });
  });

  it("email không tồn tại thì bỏ qua; tham số 0 thì không khóa", async () => {
    await inRollback(async (tx) => {
      expect(await recordFailedLogin("khongco@demo.local", {}, tx)).toBeNull();
      const member = await makeActor(tx, ["member"], "K-NHIET", "Người thử không khóa");
      const [u] = await tx.select().from(user).where(eq(user.id, member.id));
      await tx
        .insert(settings)
        .values({ key: "login_max_failed", value: 0 })
        .onConflictDoUpdate({ target: settings.key, set: { value: 0 } });
      for (let i = 0; i < 8; i++) await recordFailedLogin(u!.email, {}, tx);
      const [after] = await tx.select().from(user).where(eq(user.id, member.id));
      expect(after!.isActive).toBe(true);
      expect(after!.failedLoginCount).toBe(8);
    });
  });
});
