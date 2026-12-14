"use server";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui/action-form";
import type { ActionResult } from "@/lib/errors";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { readImageField } from "@/server/media/read-upload";
import {
  addAfterPhoto,
  approveDue,
  assignVerifier,
  removeAfterPhoto,
  requestRework,
  submitForVerification,
  updateProgress,
  verifyAndClose,
} from "@/server/services/corrective";
import { formToObject, runAction } from "./_run";

const revalidate = (id: string) => {
  revalidatePath("/corrective", "layout");
  revalidatePath(`/corrective/${id}`);
};

type Svc = (tx: Parameters<Parameters<typeof db.transaction>[0]>[0], actor: Awaited<ReturnType<typeof requireActor>>, id: string, input: unknown) => Promise<unknown>;

async function formStep(svc: Svc, id: string, fd: FormData, message: string): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => svc(tx, actor, id, formToObject(fd))));
  if (!r.ok) return r;
  revalidate(id);
  return { ok: true, data: { message } };
}

export async function progressAction(id: string, _: FormState, fd: FormData) {
  return formStep(updateProgress, id, fd, "Đã ghi tiến độ.");
}
export async function submitVerificationAction(id: string, _: FormState, fd: FormData) {
  return formStep((tx, a, i, input) => submitForVerification(tx, a, i, input), id, fd, "Đã gửi đề nghị xác nhận. Ban Điều phối sẽ phúc tra.");
}
export async function approveDueAction(id: string, _: FormState, fd: FormData) {
  return formStep((tx, a, i, input) => approveDue(tx, a, i, input), id, fd, "Đã duyệt hạn xử lý.");
}
export async function assignVerifierAction(id: string, _: FormState, fd: FormData) {
  return formStep(assignVerifier, id, fd, "Đã giao người phúc tra.");
}
export async function closeAction(id: string, _: FormState, fd: FormData) {
  return formStep((tx, a, i, input) => verifyAndClose(tx, a, i, input), id, fd, "Đã xác nhận đạt và đóng việc.");
}
export async function reworkAction(id: string, _: FormState, fd: FormData) {
  return formStep((tx, a, i, input) => requestRework(tx, a, i, input), id, fd, "Đã yêu cầu làm lại.");
}

export async function uploadAfterPhotoAction(id: string, fd: FormData): Promise<ActionResult<{ mediaId: string }>> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    const bytes = await readImageField(fd, "file", true);
    return db.transaction((tx) => addAfterPhoto(tx, actor, id, bytes!));
  });
  if (r.ok) revalidate(id);
  return r;
}

export async function removeAfterPhotoAction(id: string, mediaId: string): Promise<ActionResult<null>> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    await db.transaction((tx) => removeAfterPhoto(tx, actor, id, mediaId));
    return null;
  });
  if (r.ok) revalidate(id);
  return r;
}
