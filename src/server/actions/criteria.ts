"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui/action-form";
import { ValidationError, type ActionResult } from "@/lib/errors";
import type { FiveS } from "@/lib/labels";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { assertCan } from "@/server/authz/authorize";
import {
  cloneCriteriaSet,
  createCriteriaSet,
  createCriterion,
  deleteCriterion,
  deleteDraftSet,
  lockCriteriaSet,
  removeSamplePhoto,
  reorderCriteria,
  setSamplePhoto,
  updateCriterion,
} from "@/server/services/criteria";
import { importParsedCriteria, parseCriteriaWorkbook } from "@/server/services/criteria-import";
import { ACCEPTED_TYPES, MAX_UPLOAD_BYTES } from "@/server/media/evidence-storage";
import { formToObject, runAction } from "./_run";

const revalidateSet = (id: string) => {
  revalidatePath("/criteria");
  revalidatePath(`/criteria/${id}`);
};

export async function createCriteriaSetAction(_: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => createCriteriaSet(tx, actor, formToObject(fd) as never)));
  if (!r.ok) return r;
  revalidatePath("/criteria");
  redirect(`/criteria/${r.data.id}`);
}

export async function cloneCriteriaSetAction(setId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => cloneCriteriaSet(tx, actor, setId, formToObject(fd) as never)));
  if (!r.ok) return r;
  revalidatePath("/criteria");
  redirect(`/criteria/${r.data.id}?cloned=1`);
}

export async function lockCriteriaSetAction(setId: string, _: FormState, _fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => lockCriteriaSet(tx, actor, setId)));
  if (!r.ok) return r;
  revalidateSet(setId);
  return { ok: true, data: { message: "Đã khóa bộ tiêu chí. Muốn thay đổi cho kỳ sau, hãy nhân bản." } };
}

export async function deleteCriteriaSetAction(setId: string, _: FormState, _fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => deleteDraftSet(tx, actor, setId)));
  if (!r.ok) return r;
  revalidatePath("/criteria");
  redirect("/criteria");
}

export async function createCriterionAction(setId: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => createCriterion(tx, actor, setId, formToObject(fd) as never)));
  if (!r.ok) return r;
  revalidateSet(setId);
  return { ok: true, data: { message: `Đã thêm tiêu chí ${r.data.criterion.code}.`, warnings: r.data.warnings } };
}

export async function updateCriterionAction(id: string, _: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => updateCriterion(tx, actor, id, formToObject(fd) as never)));
  if (!r.ok) return r;
  revalidateSet(r.data.criteriaSetId);
  revalidatePath(`/criteria/${r.data.criteriaSetId}/c/${id}`);
  return { ok: true, data: { message: "Đã lưu tiêu chí." } };
}

export async function deleteCriterionAction(id: string, _: FormState, _fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => deleteCriterion(tx, actor, id)));
  if (!r.ok) return r;
  revalidateSet(r.data.criteriaSetId);
  redirect(`/criteria/${r.data.criteriaSetId}`);
}

/** Gọi từ danh sách kéo thả (không qua form). */
export async function reorderCriteriaAction(setId: string, group: FiveS, orderedIds: string[]): Promise<ActionResult> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => reorderCriteria(tx, actor, setId, group, orderedIds)));
  if (r.ok) revalidateSet(setId);
  return r.ok ? { ok: true, data: undefined } : r;
}

async function readImage(fd: FormData): Promise<Buffer> {
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) throw new ValidationError("Chọn ảnh để tải lên.");
  if (f.size > MAX_UPLOAD_BYTES) throw new ValidationError("Ảnh vượt quá 8MB.");
  if (f.type && !ACCEPTED_TYPES.includes(f.type)) throw new ValidationError("Chỉ nhận ảnh JPG, PNG, WEBP, HEIC.");
  return Buffer.from(await f.arrayBuffer());
}

export async function uploadSamplePhotoAction(
  id: string,
  kind: "sample_pass" | "sample_fail",
  _: FormState,
  fd: FormData,
): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    assertCan(actor, "criteria.manage");
    const bytes = await readImage(fd);
    return db.transaction((tx) => setSamplePhoto(tx, actor, id, kind, bytes));
  });
  if (!r.ok) return r;
  revalidateSet(r.data.criteriaSetId);
  revalidatePath(`/criteria/${r.data.criteriaSetId}/c/${id}`);
  return { ok: true, data: { message: "Đã cập nhật ảnh mẫu." } };
}

export async function removeSamplePhotoAction(
  id: string,
  kind: "sample_pass" | "sample_fail",
  _: FormState,
  _fd: FormData,
): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(() => db.transaction((tx) => removeSamplePhoto(tx, actor, id, kind)));
  if (!r.ok) return r;
  revalidateSet(r.data.criteriaSetId);
  revalidatePath(`/criteria/${r.data.criteriaSetId}/c/${id}`);
  return { ok: true, data: { message: "Đã gỡ ảnh mẫu." } };
}

/** Upload Excel cho Ban Điều phối: dùng chung hàm import với script. */
export async function importCriteriaAction(_: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    assertCan(actor, "criteria.manage");
    const f = fd.get("file");
    if (!(f instanceof File) || f.size === 0) throw new ValidationError("Chọn file Excel (.xlsx).");
    if (f.size > 4 * 1024 * 1024) throw new ValidationError("File Excel tối đa 4MB.");
    const dryRun = fd.get("dryRun") === "on";
    const parsed = await parseCriteriaWorkbook(Buffer.from(await f.arrayBuffer()));
    const report = await db.transaction((tx) =>
      importParsedCriteria(tx, parsed, { versionLabel: String(fd.get("versionLabel") ?? ""), userId: actor.id, dryRun }),
    );
    const lines = report.map(
      (x) =>
        `${x.sheetName}: ${x.count} tiêu chí${x.expected !== null && x.expected !== x.count ? ` (kỳ vọng ${x.expected}, cần kiểm tra)` : ""}`,
    );
    const safety = parsed.sheets.flatMap((s) =>
      s.criteria.filter((c) => c.severity === "safety").map((c) => `${s.sheetName} ${c.code}: gợi ý An toàn (${c.matchedKeywords.join(", ")})`),
    );
    const compares = parsed.sheets.flatMap((s) =>
      s.criteria.filter((c) => c.comparesPrevious).map((c) => `${s.sheetName} ${c.code}: so với kỳ trước`),
    );
    const warnings = [
      ...parsed.sheets.flatMap((s) => s.warnings),
      ...(parsed.skipped.length ? [`Đã bỏ qua sheet: ${parsed.skipped.join(", ")}`] : []),
    ];
    return { dryRun, lines, safety, compares, warnings };
  });
  if (!r.ok) return r;
  if (!r.data.dryRun) revalidatePath("/criteria");
  return {
    ok: true,
    data: {
      message: `${r.data.dryRun ? "Chạy thử xong, chưa ghi dữ liệu." : "Đã import, các bộ mới ở trạng thái Bản nháp."} ${r.data.lines.join("; ")}.`,
      warnings: [
        ...r.data.warnings,
        ...(r.data.safety.length ? [`Cần duyệt lại mức An toàn: ${r.data.safety.join("; ")}`] : []),
        ...(r.data.compares.length ? [`Cần duyệt lại tiêu chí so với kỳ trước: ${r.data.compares.join("; ")}`] : []),
      ],
    },
  };
}
