"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui/action-form";
import type { ActionResult } from "@/lib/errors";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { readImageField } from "@/server/media/read-upload";
import { createGuide, setGuidePublished, updateGuide } from "@/server/services/guides";
import { formToObject, runAction } from "./_run";

const revalidate = () => revalidatePath("/guides", "layout");

export async function createGuideAction(_: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    const image = await readImageField(fd, "image", false);
    return db.transaction((tx) => createGuide(tx, actor, formToObject(fd), image));
  });
  if (!r.ok) return r;
  revalidate();
  redirect(`/guides/${r.data.id}`);
}

export async function updateGuideAction(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    const image = await readImageField(fd, "image", false);
    return db.transaction((tx) => updateGuide(tx, actor, id, formToObject(fd), image));
  });
  if (!r.ok) return r;
  revalidate();
  redirect(`/guides/${id}`);
}

export async function setGuidePublishedAction(id: string, publish: boolean): Promise<ActionResult<null>> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    await db.transaction((tx) => setGuidePublished(tx, actor, id, publish));
    return null;
  });
  if (r.ok) revalidate();
  return r;
}
