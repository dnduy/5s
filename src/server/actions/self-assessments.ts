"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui/action-form";
import type { ActionResult } from "@/lib/errors";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { readImageField } from "@/server/media/read-upload";
import {
  addItemPhoto,
  confirmSelfAssessment,
  createSelfAssessment,
  extendReturnDeadline,
  removeItemPhoto,
  reviewSelfAssessment,
  saveAssessmentItem,
  saveConclusion,
  submitSelfAssessment,
  type SaveItemInput,
} from "@/server/services/self-assessments";
import { formToObject, runAction } from "./_run";

const revalidateSA = (id?: string) => {
  revalidatePath("/self-assessments");
  if (id) revalidatePath(`/self-assessments/${id}`);
  revalidatePath("/cycles", "layout");
};

export async function createSelfAssessmentAction(cycleId: string, areaId: string, _: FormState, _fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => createSelfAssessment(tx, actor, cycleId, areaId)));
  if (!r.ok) return r;
  revalidateSA();
  redirect(`/self-assessments/${r.data}`);
}

/** Tự lưu một dòng chấm; trả điểm dự kiến từ server để đối chiếu. */
export async function saveItemAction(itemId: string, input: SaveItemInput): Promise<ActionResult<{ projected: number | null }>> {
  const actor = await requireActor();
  return runAction(async () => ({
    projected: await db.transaction((tx) => saveAssessmentItem(tx, actor, itemId, input)),
  }));
}

export async function uploadItemPhotoAction(itemId: string, fd: FormData): Promise<ActionResult<{ mediaId: string }>> {
  const actor = await requireActor();
  return runAction(async () => {
    const bytes = await readImageField(fd, "file", true);
    return db.transaction((tx) => addItemPhoto(tx, actor, itemId, bytes!));
  });
}

export async function removeItemPhotoAction(itemId: string, mediaId: string): Promise<ActionResult<null>> {
  const actor = await requireActor();
  return runAction(async () => {
    await db.transaction((tx) => removeItemPhoto(tx, actor, itemId, mediaId));
    return null;
  });
}

export async function saveConclusionAction(id: string, input: { strengths: string; improvements: string }): Promise<ActionResult<null>> {
  const actor = await requireActor();
  return runAction(async () => {
    await db.transaction((tx) => saveConclusion(tx, actor, id, input));
    return null;
  });
}

export async function confirmSelfAssessmentAction(id: string): Promise<ActionResult<null>> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    await db.transaction((tx) => confirmSelfAssessment(tx, actor, id));
    return null;
  });
  if (r.ok) revalidateSA(id);
  return r;
}

export async function submitSelfAssessmentAction(id: string): Promise<ActionResult<{ score: number }>> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => submitSelfAssessment(tx, actor, id)));
  if (r.ok) revalidateSA(id);
  return r;
}

export async function reviewSelfAssessmentAction(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const input = formToObject(fd);
  const r = await runAction(() => db.transaction((tx) => reviewSelfAssessment(tx, actor, id, input)));
  if (!r.ok) return r;
  revalidateSA(id);
  return { ok: true, data: { message: input.decision === "approve" ? "Đã duyệt phiếu." : "Đã trả lại phiếu cho đơn vị." } };
}

export async function extendDeadlineAction(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => extendReturnDeadline(tx, actor, id, formToObject(fd))));
  if (!r.ok) return r;
  revalidateSA(id);
  return { ok: true, data: { message: "Đã gia hạn sửa phiếu." } };
}
