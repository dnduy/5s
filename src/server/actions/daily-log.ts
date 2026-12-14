"use server";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui/action-form";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { assertCan } from "@/server/authz/authorize";
import { readImageField } from "@/server/media/read-upload";
import { saveDailyLog } from "@/server/services/daily-logs";
import { formToObject, runAction } from "./_run";

export async function saveDailyLogAction(_: FormState, fd: FormData): Promise<FormState> {
  const actor = await requireActor();
  const r = await runAction(async () => {
    assertCan(actor, "daily_log.write");
    const photo = await readImageField(fd, "file", false);
    const o = formToObject(fd);
    return db.transaction((tx) => saveDailyLog(tx, actor, { ...(o as object), ok: (o.ok as string[] | undefined) ?? [] } as never, photo));
  });
  if (!r.ok) return r;
  revalidatePath("/daily-log");
  const missed = r.data.checkedItems.filter((i) => !i.ok).length;
  return {
    ok: true,
    data: {
      message: missed ? `Đã lưu nhật ký. Có ${missed} mục chưa đạt, ghi chú cách xử lý nếu cần.` : "Đã lưu nhật ký. Tất cả mục đều đạt.",
    },
  };
}
