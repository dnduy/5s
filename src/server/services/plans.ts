import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { addDaysISO, fmtVN, todayVN } from "@/lib/dates";
import { SCHEDULE_KINDS, type PlanStatus } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import { areas, cycles, planSchedules, unitPlans, units, user } from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import type { Actor } from "@/server/authz/actor";
import { assertCan, can, hasPerm, scopeOf } from "@/server/authz/authorize";
import { nextPlanStatus, planEditable, type PlanAction } from "@/server/domain/plans/plan-state";
import { emit } from "@/server/events";
import { listUnitAreas } from "./areas";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

const PLAN_VIEW_PERMS = ["plans.edit", "plans.approve", "cycles.manage", "dashboard.school", "dashboard.unit"] as const;
/** Số lần lặp tối đa khi khai lịch hằng tuần. */
const MAX_WEEKLY_REPEAT = 26;

function assertUuid(id: string, what = "kế hoạch") {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError(`Không tìm thấy ${what}.`);
}

function viewScope(actor: ActorLike): "global" | "unit" | "none" {
  if (scopeOf(actor, "cycles.manage") === "global" || scopeOf(actor, "dashboard.school") === "global") return "global";
  if (actor.unitId && PLAN_VIEW_PERMS.some((p) => scopeOf(actor, p) === "unit")) return "unit";
  return "none";
}

function assertCanViewPlan(actor: ActorLike, unitId: string) {
  const s = viewScope(actor);
  if (s === "global" || (s === "unit" && actor.unitId === unitId)) return;
  throw new ForbiddenError("Bạn không có quyền xem kế hoạch của đơn vị này.");
}

/** Kế hoạch theo phạm vi: Ban điều phối, lãnh đạo xem toàn trường; đơn vị xem của mình. */
export async function listPlans(conn: DbOrTx, actor: ActorLike, f: { cycleId?: string } = {}) {
  const s = viewScope(actor);
  if (s === "none") throw new ForbiddenError();
  const conds = [
    s === "unit" ? eq(unitPlans.unitId, actor.unitId!) : undefined,
    f.cycleId ? eq(unitPlans.cycleId, f.cycleId) : undefined,
  ];
  return conn
    .select({
      id: unitPlans.id,
      status: unitPlans.status,
      submittedAt: unitPlans.submittedAt,
      approvedAt: unitPlans.approvedAt,
      unitId: units.id,
      unitCode: units.code,
      unitName: units.name,
      cycleId: cycles.id,
      cycleName: cycles.name,
      cycleCode: cycles.code,
      cycleStatus: cycles.status,
      scheduleCount: sql<number>`(select count(*)::int from ${planSchedules} where ${planSchedules.unitPlanId} = ${unitPlans.id})`,
    })
    .from(unitPlans)
    .innerJoin(units, eq(units.id, unitPlans.unitId))
    .innerJoin(cycles, eq(cycles.id, unitPlans.cycleId))
    .where(and(...conds))
    .orderBy(desc(cycles.startsOn), asc(units.code));
}

async function getPlanRow(conn: DbOrTx, id: string) {
  assertUuid(id);
  const plan = await conn.query.unitPlans.findFirst({ where: eq(unitPlans.id, id) });
  if (!plan) throw new NotFoundError("Không tìm thấy kế hoạch.");
  return plan;
}

/** Chi tiết kế hoạch: khu vực + người phụ trách, lịch nhóm theo tháng, quyền thao tác. */
export async function loadPlan(conn: DbOrTx, actor: ActorLike, id: string, today = todayVN()) {
  const plan = await getPlanRow(conn, id);
  assertCanViewPlan(actor, plan.unitId);
  const cycle = await conn.query.cycles.findFirst({ where: eq(cycles.id, plan.cycleId) });
  const unit = await conn.query.units.findFirst({ where: eq(units.id, plan.unitId) });
  const unitAreas = await listUnitAreas(conn, plan.unitId, today);
  const schedules = await conn
    .select({
      id: planSchedules.id,
      areaId: planSchedules.areaId,
      areaCode: areas.code,
      areaName: areas.name,
      kind: planSchedules.kind,
      scheduledOn: planSchedules.scheduledOn,
      note: planSchedules.note,
    })
    .from(planSchedules)
    .innerJoin(areas, eq(areas.id, planSchedules.areaId))
    .where(eq(planSchedules.unitPlanId, id))
    .orderBy(asc(planSchedules.scheduledOn), asc(areas.code));
  const months = new Map<string, typeof schedules>();
  for (const s of schedules) {
    const k = s.scheduledOn.slice(0, 7);
    months.set(k, [...(months.get(k) ?? []), s]);
  }
  const names = await conn
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(inArray(user.id, [plan.submittedBy, plan.approvedBy].filter((x): x is string => !!x)));
  const nameOf = (uid: string | null) => names.find((n) => n.id === uid)?.name ?? null;
  const target = { unitId: plan.unitId };
  const editable = planEditable(plan.status) && cycle?.status === "open";
  return {
    plan: { ...plan, submittedByName: nameOf(plan.submittedBy), approvedByName: nameOf(plan.approvedBy) },
    cycle: cycle!,
    unit: unit!,
    areas: unitAreas,
    schedules,
    months: [...months.entries()].map(([month, items]) => ({ month, items })),
    blockers: await submitBlockers(conn, plan.id),
    can: {
      edit: editable && can(actor, "plans.edit", target),
      assign: cycle?.status === "open" && can(actor, "areas.assign_responsible", target),
      submit: editable && can(actor, "plans.edit", target),
      decide: plan.status === "submitted" && can(actor, "plans.approve", target),
    },
  };
}

// ---------- Lịch ----------

const optText = z
  .string()
  .trim()
  .max(500, "Ghi chú tối đa 500 ký tự.")
  .optional()
  .transform((v) => (v ? v : null));

export const scheduleSchema = z.object({
  areaId: z.uuid("Chọn khu vực."),
  kind: z.enum(SCHEDULE_KINDS, { message: "Chọn loại lịch." }),
  scheduledOn: z.iso.date({ message: "Ngày không hợp lệ." }),
  note: optText,
  repeatWeekly: z
    .union([z.boolean(), z.literal("on"), z.literal("")])
    .optional()
    .transform((v) => v === true || v === "on"),
});

async function lockEditablePlan(tx: DbOrTx, actor: ActorLike, planId: string) {
  assertUuid(planId);
  await tx.execute(sql`select id from ${unitPlans} where ${unitPlans.id} = ${planId} for update`);
  const plan = await getPlanRow(tx, planId);
  assertCan(actor, "plans.edit", { unitId: plan.unitId });
  const cycle = await tx.query.cycles.findFirst({ where: eq(cycles.id, plan.cycleId) });
  if (cycle?.status !== "open") throw new ValidationError("Chu kỳ không ở trạng thái đang diễn ra.");
  if (!planEditable(plan.status))
    throw new ValidationError(
      plan.status === "approved"
        ? "Kế hoạch đã được duyệt, không sửa được."
        : "Kế hoạch đang chờ duyệt, không sửa được. Chờ Trưởng đơn vị duyệt hoặc trả lại.",
    );
  return { plan, cycle };
}

/** Thêm lịch; có thể lặp hằng tuần đến hết chu kỳ. */
export async function addSchedule(tx: DbOrTx, actor: ActorLike, planId: string, input: z.input<typeof scheduleSchema>) {
  const { plan, cycle } = await lockEditablePlan(tx, actor, planId);
  const v = scheduleSchema.parse(input);
  const area = await tx.query.areas.findFirst({ where: eq(areas.id, v.areaId) });
  if (!area || area.unitId !== plan.unitId || !area.isActive) throw new ValidationError("Khu vực không thuộc đơn vị.");
  if (v.scheduledOn < cycle.startsOn || v.scheduledOn > cycle.endsOn)
    throw new ValidationError(`Ngày phải trong chu kỳ, từ ${fmtVN(cycle.startsOn)} đến ${fmtVN(cycle.endsOn)}.`);
  const dates = [v.scheduledOn];
  if (v.repeatWeekly) {
    let d = addDaysISO(v.scheduledOn, 7);
    while (d <= cycle.endsOn && dates.length < MAX_WEEKLY_REPEAT) {
      dates.push(d);
      d = addDaysISO(d, 7);
    }
  }
  const rows = await tx
    .insert(planSchedules)
    .values(dates.map((scheduledOn) => ({ unitPlanId: planId, areaId: v.areaId, kind: v.kind, scheduledOn, note: v.note, createdBy: actor.id })))
    .returning();
  return rows.length;
}

export async function deleteSchedule(tx: DbOrTx, actor: ActorLike, scheduleId: string) {
  assertUuid(scheduleId, "lịch");
  const s = await tx.query.planSchedules.findFirst({ where: eq(planSchedules.id, scheduleId) });
  if (!s) throw new NotFoundError("Không tìm thấy lịch.");
  await lockEditablePlan(tx, actor, s.unitPlanId);
  await tx.delete(planSchedules).where(eq(planSchedules.id, scheduleId));
  return s.unitPlanId;
}

// ---------- Nộp, duyệt, trả lại ----------

/** Điều kiện nộp: có ít nhất 1 lịch; mọi khu vực đang hoạt động đều có người phụ trách. */
export async function submitBlockers(conn: DbOrTx, planId: string, today = todayVN()): Promise<string[]> {
  const plan = await getPlanRow(conn, planId);
  const out: string[] = [];
  const [n] = await conn.select({ n: count() }).from(planSchedules).where(eq(planSchedules.unitPlanId, planId));
  if (!n?.n) out.push("Chưa khai lịch nào.");
  const unitAreas = await listUnitAreas(conn, plan.unitId, today);
  const missing = unitAreas.filter((a) => !a.responsibleId);
  if (missing.length) out.push(`Còn ${missing.length} khu vực chưa có người phụ trách: ${missing.map((m) => m.code).join(", ")}.`);
  return out;
}

async function transition(tx: DbOrTx, actor: ActorLike, planId: string, action: PlanAction, reason?: string) {
  assertUuid(planId);
  await tx.execute(sql`select id from ${unitPlans} where ${unitPlans.id} = ${planId} for update`);
  const before = await getPlanRow(tx, planId);
  assertCan(actor, action === "submit" ? "plans.edit" : "plans.approve", { unitId: before.unitId });
  const cycle = await tx.query.cycles.findFirst({ where: eq(cycles.id, before.cycleId) });
  if (cycle?.status !== "open") throw new ValidationError("Chu kỳ không ở trạng thái đang diễn ra.");
  const to = nextPlanStatus(before.status, action);
  if (!to) throw new ValidationError(transitionError(before.status, action));
  const now = new Date();
  const patch: Partial<typeof unitPlans.$inferInsert> =
    action === "submit"
      ? { status: to, submittedBy: actor.id, submittedAt: now, returnReason: null }
      : action === "approve"
        ? { status: to, approvedBy: actor.id, approvedAt: now }
        : { status: to, returnReason: reason ?? null };
  const [after] = await tx.update(unitPlans).set(patch).where(eq(unitPlans.id, planId)).returning();
  await auditLog(tx, { userId: actor.id, action, type: "unit_plan", id: planId, before, after });
  return after!;
}

function transitionError(status: PlanStatus, action: PlanAction): string {
  if (action === "submit") return status === "approved" ? "Kế hoạch đã được duyệt." : "Kế hoạch đã nộp, đang chờ duyệt.";
  return "Chỉ duyệt hoặc trả lại kế hoạch đang chờ duyệt.";
}

export async function submitPlan(tx: DbOrTx, actor: ActorLike, planId: string, input: { note?: string } = {}) {
  const plan = await getPlanRow(tx, planId);
  assertCan(actor, "plans.edit", { unitId: plan.unitId });
  const blockers = await submitBlockers(tx, planId);
  if (blockers.length) throw new ValidationError(blockers[0]!, blockers);
  const note = optText.parse(input.note);
  if (note !== undefined) await tx.update(unitPlans).set({ note }).where(eq(unitPlans.id, planId));
  const after = await transition(tx, actor, planId, "submit");
  await emit(tx, "UnitPlanSubmitted", { planId, actorId: actor.id });
  return after;
}

/** Chỉ Trưởng đơn vị của đơn vị đó duyệt (plans.approve phạm vi đơn vị). */
export async function approvePlan(tx: DbOrTx, actor: ActorLike, planId: string) {
  const after = await transition(tx, actor, planId, "approve");
  await emit(tx, "UnitPlanDecided", { planId, actorId: actor.id, decision: "approved" });
  return after;
}

export async function returnPlan(tx: DbOrTx, actor: ActorLike, planId: string, input: { reason?: string }) {
  const reason = z.string().trim().min(5, "Nhập lý do trả lại (ít nhất 5 ký tự).").max(1000).parse(input.reason ?? "");
  const after = await transition(tx, actor, planId, "return", reason);
  await emit(tx, "UnitPlanDecided", { planId, actorId: actor.id, decision: "returned" });
  return after;
}

export function canSeePlans(actor: ActorLike): boolean {
  return hasPerm(actor, [...PLAN_VIEW_PERMS]) && viewScope(actor) !== "none";
}
