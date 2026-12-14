"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui/action-form";
import type { ActionResult } from "@/lib/errors";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { readImageField } from "@/server/media/read-upload";
import {
  addInspectionPhoto,
  createCrossRound,
  createInspectionRound,
  publishInspection,
  removeInspectionPhoto,
  saveInspectionConclusion,
  saveInspectionItem,
  submitInspectionFeedback,
} from "@/server/services/inspections";
import { formToObject, runAction } from "./_run";

const revalidateInspections = (id?: string) => {
  revalidatePath("/inspections", "layout");
  if (id) revalidatePath(`/inspections/${id}`);
};

/** Form lập đợt: mỗi đơn vị một dòng, ô chọn unit[] và người chấm assessor_<unitId>. */
function roundInput(fd: FormData) {
  const o = formToObject(fd);
  const unitIds = (o.unit as string[] | undefined) ?? [];
  return {
    cycleId: o.cycleId,
    type: o.type,
    name: o.name,
    plannedOn: o.plannedOn,
    assignments: unitIds.map((u) => ({ unitId: u, assessorId: o[`assessor_${u}`] ?? "" })),
  };
}

export async function createRoundAction(_: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => createInspectionRound(tx, actor, roundInput(fd))));
  if (!r.ok) return r;
  revalidateInspections();
  redirect(`/inspections/rounds/${r.data.id}`);
}

/** Form kiểm tra chéo: pair[] = đơn vị được kiểm tra; inspector_<unitId>, reason_<unitId>. */
export async function createCrossRoundAction(_: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const o = formToObject(fd);
  const inspected = (o.pair as string[] | undefined) ?? [];
  const input = {
    cycleId: o.cycleId,
    name: o.name,
    plannedOn: o.plannedOn,
    pairs: inspected.map((u) => ({
      inspectedUnitId: u,
      inspectorUserId: o[`inspector_${u}`] ?? "",
      reason: (o[`reason_${u}`] as string | undefined) || undefined,
    })),
  };
  const r = await runAction(() => db.transaction((tx) => createCrossRound(tx, actor, input)));
  if (!r.ok) return r;
  revalidateInspections();
  redirect(`/inspections/rounds/${r.data.id}`);
}

export async function saveInspectionItemAction(itemId: string, input: unknown): Promise<ActionResult<{ projected: number | null }>> {
  const actor = await requireActor();
  return runAction(async () => ({
    projected: await db.transaction((tx) => saveInspectionItem(tx, actor, itemId, input)),
  }));
}

export async function uploadInspectionPhotoAction(itemId: string, fd: FormData): Promise<ActionResult<{ mediaId: string }>> {
  const actor = await requireActor();
  return runAction(async () => {
    const bytes = await readImageField(fd, "file", true);
    return db.transaction((tx) => addInspectionPhoto(tx, actor, itemId, bytes!));
  });
}

export async function removeInspectionPhotoAction(itemId: string, mediaId: string): Promise<ActionResult<null>> {
  const actor = await requireActor();
  return runAction(async () => {
    await db.transaction((tx) => removeInspectionPhoto(tx, actor, itemId, mediaId));
    return null;
  });
}

export async function saveInspectionConclusionAction(
  id: string,
  input: { strengths: string; improvements: string },
): Promise<ActionResult<null>> {
  const actor = await requireActor();
  return runAction(async () => {
    await db.transaction((tx) => saveInspectionConclusion(tx, actor, id, input));
    return null;
  });
}

export async function publishInspectionAction(id: string): Promise<ActionResult<{ score: number }>> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => publishInspection(tx, actor, id)));
  if (r.ok) revalidateInspections(id);
  return r.ok ? { ok: true, data: { score: r.data.score } } : r;
}

export async function submitFeedbackAction(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => submitInspectionFeedback(tx, actor, id, formToObject(fd))));
  if (!r.ok) return r;
  revalidateInspections(id);
  return { ok: true, data: { message: "Đã gửi ý kiến. Điểm kiểm tra không thay đổi; Ban Điều phối sẽ xem xét." } };
}
