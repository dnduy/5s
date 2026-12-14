import { forbidden, notFound } from "next/navigation";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { requireActor, type Actor } from "./actor";
import { hasPerm } from "./authorize";
import type { Permission } from "./permissions";

/** Trang cần một trong các quyền; không có thì trả 403 (forbidden.tsx). */
export async function requirePagePerm(perms: Permission | Permission[]): Promise<Actor> {
  const actor = await requireActor();
  if (!hasPerm(actor, perms)) forbidden();
  return actor;
}

/** Chuyển lỗi nghiệp vụ thành 403/404 khi đọc dữ liệu cho trang. */
export async function pageData<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ForbiddenError) forbidden();
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
}
