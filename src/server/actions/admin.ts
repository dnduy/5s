"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui/action-form";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { assertCan } from "@/server/authz/authorize";
import { createUser, resetUserPassword, updateUser } from "@/server/services/users";
import { createUnit, updateUnit } from "@/server/services/units";
import { assignResponsible, createArea, updateArea } from "@/server/services/areas";
import { parseSettingInput, updateSetting } from "@/server/services/settings-admin";
import type { SettingKey } from "@/server/settings/defaults";
import { formToObject, runAction } from "./_run";

const bool = (v: unknown) => v === "on" || v === "true";

// ---------- Người dùng ----------

export async function createUserAction(_: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    assertCan(actor, "users.manage");
    const v = formToObject(fd);
    return db.transaction((tx) => createUser(tx, actor, v as never));
  });
  if (!r.ok) return r;
  revalidatePath("/admin/users");
  redirect(`/admin/users/${r.data.id}?created=1`);
}

export async function updateUserAction(userId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    assertCan(actor, "users.manage");
    const v = formToObject(fd);
    return db.transaction((tx) =>
      updateUser(tx, actor, userId, { ...(v as object), roles: (v.roles as string[]) ?? [], isActive: bool(v.isActive) } as never),
    );
  });
  if (!r.ok) return r;
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
  return { ok: true, data: { message: "Đã lưu thông tin người dùng.", warnings: r.data.warnings } };
}

export async function resetPasswordAction(userId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    assertCan(actor, "users.manage");
    await db.transaction((tx) => resetUserPassword(tx, actor, userId, String(fd.get("password") ?? "")));
  });
  if (!r.ok) return r;
  return {
    ok: true,
    data: { message: "Đã đặt mật khẩu tạm. Người dùng phải đổi mật khẩu ở lần đăng nhập tới." },
  };
}

// ---------- Đơn vị ----------

export async function createUnitAction(_: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    assertCan(actor, "units.manage");
    return db.transaction((tx) => createUnit(tx, actor, formToObject(fd) as never));
  });
  if (!r.ok) return r;
  revalidatePath("/units");
  return { ok: true, data: { message: `Đã tạo đơn vị ${r.data.name}.` } };
}

export async function updateUnitAction(unitId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    assertCan(actor, "units.manage");
    const v = formToObject(fd);
    return db.transaction((tx) => updateUnit(tx, actor, unitId, { ...(v as object), isActive: bool(v.isActive) } as never));
  });
  if (!r.ok) return r;
  revalidatePath("/units");
  revalidatePath(`/units/${unitId}`);
  return { ok: true, data: { message: "Đã lưu đơn vị.", warnings: r.data.warnings } };
}

// ---------- Khu vực ----------

export async function createAreaAction(_: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    assertCan(actor, "areas.manage");
    return db.transaction((tx) => createArea(tx, actor, formToObject(fd) as never));
  });
  if (!r.ok) return r;
  revalidatePath("/areas");
  redirect(`/areas/${r.data.id}?created=1`);
}

export async function updateAreaAction(areaId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    assertCan(actor, "areas.manage");
    const v = formToObject(fd);
    await db.transaction((tx) => updateArea(tx, actor, areaId, { ...(v as object), isActive: bool(v.isActive) } as never));
  });
  if (!r.ok) return r;
  revalidatePath("/areas");
  revalidatePath(`/areas/${areaId}`);
  return { ok: true, data: { message: "Đã lưu khu vực." } };
}

export async function assignResponsibleAction(areaId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    assertCan(actor, "areas.assign_responsible");
    const v = formToObject(fd);
    await db.transaction((tx) => assignResponsible(tx, actor, { ...(v as object), areaId } as never));
  });
  if (!r.ok) return r;
  revalidatePath("/areas");
  revalidatePath(`/areas/${areaId}`);
  revalidatePath("/config-warnings");
  return { ok: true, data: { message: "Đã đổi người phụ trách." } };
}

// ---------- Tham số ----------

export async function updateSettingAction(key: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    assertCan(actor, "settings.manage");
    const raw = parseSettingInput(key as SettingKey, String(fd.get("value") ?? ""));
    return db.transaction((tx) => updateSetting(tx, actor, key, raw));
  });
  if (!r.ok) return r;
  revalidatePath("/admin/settings");
  return { ok: true, data: { message: r.data.changed ? "Đã lưu tham số." : "Giá trị không đổi." } };
}
