"use server";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui/action-form";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { addSchedule, approvePlan, deleteSchedule, returnPlan, submitPlan } from "@/server/services/plans";
import { formToObject, runAction } from "./_run";

const revalidatePlan = (id: string) => {
  revalidatePath("/plans");
  revalidatePath(`/plans/${id}`);
  revalidatePath("/cycles", "layout");
};

export async function addScheduleAction(planId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => addSchedule(tx, actor, planId, formToObject(fd) as never)));
  if (!r.ok) return r;
  revalidatePlan(planId);
  return { ok: true, data: { message: r.data > 1 ? `Đã thêm ${r.data} buổi.` : "Đã thêm lịch." } };
}

export async function deleteScheduleAction(scheduleId: string, _: FormState, _fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => deleteSchedule(tx, actor, scheduleId)));
  if (!r.ok) return r;
  revalidatePlan(r.data);
  return { ok: true, data: { message: "Đã xóa lịch." } };
}

export async function submitPlanAction(planId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => submitPlan(tx, actor, planId, formToObject(fd) as never)));
  if (!r.ok) return r;
  revalidatePlan(planId);
  return { ok: true, data: { message: "Đã nộp kế hoạch, chờ Trưởng đơn vị duyệt." } };
}

export async function approvePlanAction(planId: string, _: FormState, _fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => approvePlan(tx, actor, planId)));
  if (!r.ok) return r;
  revalidatePlan(planId);
  return { ok: true, data: { message: "Đã duyệt kế hoạch." } };
}

export async function returnPlanAction(planId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => returnPlan(tx, actor, planId, formToObject(fd) as never)));
  if (!r.ok) return r;
  revalidatePlan(planId);
  return { ok: true, data: { message: "Đã trả lại kế hoạch kèm lý do." } };
}
