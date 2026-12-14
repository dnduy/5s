import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { user } from "@/server/db/schema";

export interface Actor {
  id: string;
  name: string;
  email: string;
  unitId: string | null;
  mustChangePassword: boolean;
  auditorCertifiedAt: Date | null;
  roles: string[];
}

/** Đọc người dùng hiện tại một lần cho mỗi request (React.cache). */
export const getActor = cache(async (): Promise<Actor | null> => {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  const u = await db.query.user.findFirst({ where: eq(user.id, s.user.id) });
  if (!u || !u.isActive) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    unitId: u.unitId,
    mustChangePassword: u.mustChangePassword,
    auditorCertifiedAt: u.auditorCertifiedAt,
    roles: [],
  };
});

/** Bắt buộc đăng nhập; chuyển về /login nếu chưa có phiên. */
export async function requireActor(): Promise<Actor> {
  const a = await getActor();
  if (!a) redirect("/login");
  return a;
}
