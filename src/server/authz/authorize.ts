import { inArray, sql, type SQL, type AnyColumn } from "drizzle-orm";
import { ForbiddenError } from "@/lib/errors";
import type { PermissionScope } from "@/lib/labels";
import type { Actor } from "./actor";
import type { Permission } from "./permissions";

/** Đối tượng được thao tác. unitId: đơn vị sở hữu; assigned: actor được giao đối tượng này (kiểm tra viên). */
export interface AuthzTarget {
  unitId?: string | null;
  assigned?: boolean;
}

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

export function scopeOf(actor: ActorLike, perm: Permission): PermissionScope | null {
  return actor.perms.get(perm) ?? null;
}

/** Có quyền ở bất kỳ phạm vi nào (dùng cho menu, nút). */
export function hasPerm(actor: ActorLike, perm: Permission | readonly Permission[]): boolean {
  const list = Array.isArray(perm) ? perm : [perm as Permission];
  return list.some((p) => actor.perms.has(p));
}

/** Kiểm tra quyền trên một đối tượng cụ thể (docs/05: ◐ = đơn vị mình hoặc được giao). */
export function can(actor: ActorLike, perm: Permission, target?: AuthzTarget): boolean {
  const scope = scopeOf(actor, perm);
  if (!scope) return false;
  if (scope === "global" || !target) return true;
  if (scope === "unit") return !!actor.unitId && target.unitId === actor.unitId;
  return target.assigned === true;
}

/** Ném ForbiddenError (403) nếu không có quyền. Gọi ở đầu mọi Server Action và lặp lại trong service. */
export function assertCan(actor: ActorLike, perm: Permission, target?: AuthzTarget, message?: string): void {
  if (!can(actor, perm, target)) throw new ForbiddenError(message);
}

export const authorize = assertCan;

/** Điều kiện WHERE giới hạn danh sách theo phạm vi quyền. undefined = không giới hạn. */
export function scopeToActor(actor: ActorLike, perm: Permission, unitColumn: AnyColumn): SQL | undefined {
  const scope = scopeOf(actor, perm);
  if (scope === "global") return undefined;
  if (scope === "unit" && actor.unitId) return inArray(unitColumn, [actor.unitId]);
  return sql`false`;
}

/**
 * Phạm vi xem dữ liệu tổ chức (đơn vị, khu vực): toàn trường nếu có quyền toàn trường về điều hành,
 * đơn vị mình nếu có bất kỳ quyền ◐ theo đơn vị, ngược lại không xem được.
 */
const SCHOOL_VIEW_PERMS: Permission[] = [
  "units.manage",
  "areas.manage",
  "dashboard.school",
  "self_assessment.review",
  "inspections.schedule",
];

export function orgViewScope(actor: ActorLike): "global" | "unit" | "none" {
  if (SCHOOL_VIEW_PERMS.some((p) => scopeOf(actor, p) === "global")) return "global";
  if (actor.unitId && [...actor.perms.values()].some((s) => s === "unit")) return "unit";
  return "none";
}

export function scopeOrgView(actor: ActorLike, unitColumn: AnyColumn): SQL | undefined {
  const s = orgViewScope(actor);
  if (s === "global") return undefined;
  if (s === "unit" && actor.unitId) return inArray(unitColumn, [actor.unitId]);
  return sql`false`;
}

export function assertCanViewUnit(actor: ActorLike, unitId: string): void {
  const s = orgViewScope(actor);
  if (s === "global") return;
  if (s === "unit" && actor.unitId === unitId) return;
  throw new ForbiddenError("Bạn không có quyền xem dữ liệu của đơn vị này.");
}
