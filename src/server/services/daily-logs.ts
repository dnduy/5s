import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { addDaysISO, todayVN } from "@/lib/dates";
import { DAILY_SESSIONS } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import { areas, cycles, dailyLogs, user } from "@/server/db/schema";
import type { Actor } from "@/server/authz/actor";
import { assertCan, scopeOf } from "@/server/authz/authorize";
import { saveEvidence } from "@/server/media/evidence-storage";
import { readSetting } from "@/server/settings/get-setting";
import { listUnitAreas } from "./areas";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

/** Số ngày được ghi bù nhật ký. */
export const DAILY_LOG_BACKFILL_DAYS = 7;

function unitOf(actor: ActorLike): string {
  if (!scopeOf(actor, "daily_log.write") || !actor.unitId)
    throw new ForbiddenError("Bạn cần thuộc một đơn vị và có quyền ghi nhật ký 5S.");
  return actor.unitId;
}

/** Khu vực của đơn vị mình để ghi nhật ký; khu vực mình phụ trách đứng đầu. */
export async function dailyLogAreas(conn: DbOrTx, actor: ActorLike, day = todayVN()) {
  const unitId = unitOf(actor);
  const list = await listUnitAreas(conn, unitId, day);
  return [...list].sort((a, b) => Number(b.responsibleId === actor.id) - Number(a.responsibleId === actor.id));
}

export const dailyLogSchema = z.object({
  areaId: z.uuid("Chọn khu vực."),
  logDate: z.iso.date({ message: "Ngày không hợp lệ." }),
  session: z.enum(DAILY_SESSIONS, { message: "Chọn đầu buổi hoặc cuối buổi." }),
  ok: z.array(z.coerce.number().int().min(0)).optional().default([]),
  note: z
    .string()
    .trim()
    .max(1000, "Ghi chú tối đa 1000 ký tự.")
    .optional()
    .transform((v) => (v ? v : null)),
});

/**
 * Ghi nhật ký 5 phút đầu/cuối buổi (D12): tích có/không theo danh sách mục trong tham số, ghi chú, ảnh tùy chọn.
 * Mỗi khu vực một bản ghi cho mỗi buổi mỗi ngày; ghi lại thì cập nhật. Không tính vào điểm.
 */
export async function saveDailyLog(
  tx: DbOrTx,
  actor: ActorLike,
  input: z.input<typeof dailyLogSchema>,
  photo?: Buffer | null,
  today = todayVN(),
) {
  const v = dailyLogSchema.parse(input);
  const area = await tx.query.areas.findFirst({ where: eq(areas.id, v.areaId) });
  if (!area || !area.isActive) throw new NotFoundError("Không tìm thấy khu vực.");
  assertCan(actor, "daily_log.write", { unitId: area.unitId });
  if (v.logDate > today) throw new ValidationError("Không ghi nhật ký cho ngày chưa tới.");
  if (v.logDate < addDaysISO(today, -DAILY_LOG_BACKFILL_DAYS))
    throw new ValidationError(`Chỉ ghi bù trong ${DAILY_LOG_BACKFILL_DAYS} ngày gần nhất.`);
  const items = await readSetting("daily_log_items", tx);
  const okSet = new Set(v.ok);
  const checkedItems = items.map((item, i) => ({ item, ok: okSet.has(i) }));
  let mediaId: string | null | undefined;
  if (photo && photo.byteLength > 0) {
    const [cycle] = await tx
      .select({ id: cycles.id, code: cycles.code })
      .from(cycles)
      .where(and(eq(cycles.status, "open"), lte(cycles.startsOn, v.logDate), gte(cycles.endsOn, v.logDate)))
      .limit(1);
    const saved = await saveEvidence(tx, {
      bytes: photo,
      kind: "other",
      uploadedBy: actor.id,
      codes: { cycleCode: cycle?.code ?? "nhat-ky", areaCode: area.code, criterionCode: `NHATKY-${v.session}` },
      ids: { areaId: area.id, cycleId: cycle?.id ?? null },
    });
    mediaId = saved.id;
  }
  const values = { userId: actor.id, checkedItems, note: v.note, ...(mediaId ? { mediaId } : {}) };
  const [row] = await tx
    .insert(dailyLogs)
    .values({ areaId: v.areaId, logDate: v.logDate, session: v.session, ...values })
    .onConflictDoUpdate({ target: [dailyLogs.areaId, dailyLogs.logDate, dailyLogs.session], set: values })
    .returning();
  return row!;
}

/** Nhật ký của đơn vị trong khoảng ngày. */
export async function listDailyLogs(
  conn: DbOrTx,
  actor: ActorLike,
  f: { from?: string; to?: string; areaId?: string } = {},
  today = todayVN(),
) {
  const unitId = unitOf(actor);
  const to = f.to ?? today;
  const from = f.from ?? addDaysISO(to, -13);
  const unitAreaIds = (await listUnitAreas(conn, unitId, today)).map((a) => a.id);
  if (unitAreaIds.length === 0) return { from, to, rows: [] };
  const rows = await conn
    .select({
      id: dailyLogs.id,
      areaId: areas.id,
      areaCode: areas.code,
      areaName: areas.name,
      logDate: dailyLogs.logDate,
      session: dailyLogs.session,
      checkedItems: dailyLogs.checkedItems,
      note: dailyLogs.note,
      mediaId: dailyLogs.mediaId,
      userName: user.name,
      updatedAt: dailyLogs.updatedAt,
    })
    .from(dailyLogs)
    .innerJoin(areas, eq(areas.id, dailyLogs.areaId))
    .innerJoin(user, eq(user.id, dailyLogs.userId))
    .where(
      and(
        inArray(dailyLogs.areaId, f.areaId ? unitAreaIds.filter((a) => a === f.areaId) : unitAreaIds),
        gte(dailyLogs.logDate, from),
        lte(dailyLogs.logDate, to),
      ),
    )
    .orderBy(desc(dailyLogs.logDate), asc(areas.code), asc(dailyLogs.session));
  return { from, to, rows };
}
