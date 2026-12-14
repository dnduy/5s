"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui/action-form";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import {
  createCycle,
  deleteDraftCycle,
  openCycle,
  setCycleCriteriaSets,
  setCycleUnitDates,
  updateCycleInfo,
  type CycleInfoInput,
} from "@/server/services/cycles";
import { closeCycle } from "@/server/services/cycle-close";
import { formToObject, runAction } from "./_run";

const revalidateCycle = (id: string) => {
  revalidatePath("/cycles");
  revalidatePath(`/cycles/${id}`);
};

function infoFrom(fd: FormData): CycleInfoInput {
  const o = formToObject(fd);
  return { ...(o as object), unitIds: (o.unitIds as string[] | undefined) ?? [] } as CycleInfoInput;
}

export async function createCycleAction(_: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => createCycle(tx, actor, infoFrom(fd))));
  if (!r.ok) return r;
  revalidatePath("/cycles");
  redirect(`/cycles/${r.data.id}/setup?step=2`);
}

export async function updateCycleInfoAction(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => updateCycleInfo(tx, actor, id, infoFrom(fd))));
  if (!r.ok) return r;
  revalidateCycle(id);
  redirect(`/cycles/${id}/setup?step=2`);
}

export async function deleteCycleAction(id: string, _: FormState, _fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => deleteDraftCycle(tx, actor, id)));
  if (!r.ok) return r;
  revalidatePath("/cycles");
  redirect("/cycles");
}

/** Form bước 2: mỗi loại khu vực một ô chọn tên set_<areaTypeId>. */
export async function setCycleCriteriaSetsAction(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const choice: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (k.startsWith("set_") && typeof v === "string") choice[k.slice(4)] = v;
  const r = await runAction(() => db.transaction((tx) => setCycleCriteriaSets(tx, actor, id, choice)));
  if (!r.ok) return r;
  revalidateCycle(id);
  redirect(`/cycles/${id}/setup?step=3`);
}

/** Form bước 3 (và màn hình chu kỳ đang mở): due_<unitId>, insp_<unitId>. */
export async function setCycleUnitDatesAction(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const rows = new Map<string, { unitId: string; selfAssessmentDueOn?: string; inspectionPlannedOn?: string }>();
  for (const [k, v] of fd.entries()) {
    if (typeof v !== "string") continue;
    const m = /^(due|insp)_(.+)$/.exec(k);
    if (!m) continue;
    const row = rows.get(m[2]!) ?? { unitId: m[2]! };
    if (m[1] === "due") row.selfAssessmentDueOn = v;
    else row.inspectionPlannedOn = v;
    rows.set(m[2]!, row);
  }
  const r = await runAction(() => db.transaction((tx) => setCycleUnitDates(tx, actor, id, [...rows.values()])));
  if (!r.ok) return r;
  revalidateCycle(id);
  return { ok: true, data: { message: r.data ? `Đã lưu ngày cho ${r.data} đơn vị.` : "Không có thay đổi." } };
}

export async function openCycleAction(id: string, _: FormState, _fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => openCycle(tx, actor, id)));
  if (!r.ok) return r;
  revalidateCycle(id);
  revalidatePath("/criteria");
  revalidatePath("/plans");
  redirect(`/cycles/${id}?opened=1`);
}

/** Bước 2 của đóng kỳ: nhập lại mã chu kỳ để xác nhận (BR-33). */
export async function closeCycleAction(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => closeCycle(tx, actor, id, formToObject(fd))));
  if (!r.ok) return r;
  revalidateCycle(id);
  revalidatePath("/");
  revalidatePath("/reports");
  redirect(`/reports?cycle=${id}&closed=1`);
}
