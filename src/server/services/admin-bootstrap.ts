import type { DbOrTx } from "@/server/db";

/** P00: chưa có bảng vai trò; P01 thay bằng gán vai trò thật. */
export async function grantRoleByCode(_conn: DbOrTx, _userId: string, _role: string): Promise<void> {}
