"use server";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui/action-form";
import type { ActionResult } from "@/lib/errors";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { readImageField } from "@/server/media/read-upload";
import { createRedTag, decideRedTag, holdRedTag } from "@/server/services/red-tags";
import { formToObject, runAction } from "./_run";

const revalidate = (id?: string) => {
  revalidatePath("/red-tags", "layout");
  if (id) revalidatePath(`/red-tags/${id}`);
};

/** Dán thẻ đỏ từ điện thoại. Trả id và mã để màn hình chuyển sang thẻ vừa tạo. */
export async function createRedTagAction(fd: FormData): Promise<ActionResult<{ id: string; code: string }>> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    const bytes = await readImageField(fd, "file", false);
    const t = await db.transaction((tx) => createRedTag(tx, actor, formToObject(fd), bytes));
    return { id: t.id, code: t.code };
  });
  if (r.ok) revalidate(r.data.id);
  return r;
}

export async function holdRedTagAction(id: string): Promise<ActionResult<null>> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    await db.transaction((tx) => holdRedTag(tx, actor, id));
    return null;
  });
  if (r.ok) revalidate(id);
  return r;
}

export async function decideRedTagAction(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => decideRedTag(tx, actor, id, formToObject(fd))));
  if (!r.ok) return r;
  revalidate(id);
  return { ok: true, data: { message: "Đã ghi quyết định xử lý." } };
}
