"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui/action-form";
import { fmtVN } from "@/lib/dates";
import type { ActionResult } from "@/lib/errors";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { readImageField } from "@/server/media/read-upload";
import {
  addMaterial,
  addQuestion,
  assignCourse,
  createCourse,
  deleteMaterial,
  deleteQuestion,
  submitQuiz,
  updateCourse,
} from "@/server/services/training";
import { formToObject, runAction } from "./_run";

const revalidate = () => revalidatePath("/training", "layout");

export async function createCourseAction(_: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => createCourse(tx, actor, formToObject(fd))));
  if (!r.ok) return r;
  revalidate();
  redirect(`/training/${r.data.id}`);
}

export async function updateCourseAction(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => updateCourse(tx, actor, id, formToObject(fd))));
  if (!r.ok) return r;
  revalidate();
  redirect(`/training/${id}`);
}

export async function addMaterialAction(courseId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    const image = await readImageField(fd, "image", false);
    await db.transaction((tx) => addMaterial(tx, actor, courseId, formToObject(fd), image));
    return { message: "Đã thêm tài liệu." };
  });
  if (r.ok) revalidate();
  return r;
}

export async function deleteMaterialAction(id: string): Promise<ActionResult<null>> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    await db.transaction((tx) => deleteMaterial(tx, actor, id));
    return null;
  });
  if (r.ok) revalidate();
  return r;
}

export async function addQuestionAction(courseId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    await db.transaction((tx) => addQuestion(tx, actor, courseId, formToObject(fd)));
    return { message: "Đã thêm câu hỏi." };
  });
  if (r.ok) revalidate();
  return r;
}

export async function deleteQuestionAction(id: string): Promise<ActionResult<null>> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    await db.transaction((tx) => deleteQuestion(tx, actor, id));
    return null;
  });
  if (r.ok) revalidate();
  return r;
}

export async function assignCourseAction(courseId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    const res = await db.transaction((tx) => assignCourse(tx, actor, courseId, formToObject(fd)));
    const kept = res.matched - res.added;
    return {
      message:
        res.matched === 0
          ? "Không có người dùng nào khớp điều kiện."
          : `Đã giao cho ${res.added} người, hạn ${fmtVN(res.dueOn)}.${kept ? ` ${kept} người đã được giao từ trước nên giữ nguyên.` : ""}`,
    };
  });
  if (r.ok) revalidate();
  return r;
}

export async function submitQuizAction(courseId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const answers: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (k.startsWith("q_") && typeof v === "string") answers[k.slice(2)] = v;
  const r = await runAction(async () => {
    const res = await db.transaction((tx) => submitQuiz(tx, actor, courseId, answers));
    return {
      message: res.passed
        ? `Bạn đạt ${res.score}/100 điểm (${res.correct}/${res.total} câu đúng) và đã hoàn thành khóa.${res.certified ? " Bạn đã đủ điều kiện được giao chấm." : ""}`
        : `Bạn được ${res.score}/100 điểm (${res.correct}/${res.total} câu đúng), chưa đạt mức ${res.passScore}. Bạn xem lại tài liệu rồi làm lại nhé.`,
    };
  });
  if (r.ok) revalidate();
  return r;
}
