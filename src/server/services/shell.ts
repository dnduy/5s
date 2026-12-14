import { filterNav, mobileItems, type NavGroup, type NavItem } from "@/lib/nav";
import { roleLabels } from "@/lib/labels";
import type { Actor } from "@/server/authz/actor";
import { db } from "@/server/db";
import { unreadAlertCount } from "./alerts";
import { correctiveBadge } from "./corrective";

export interface ShellData {
  groups: NavGroup[];
  mobile: NavItem[];
  badges: { corrective?: number; alerts?: number };
  user: { name: string; roleLabel: string };
  foot: { title: string; text: string; percent: number } | null;
}

/** Dữ liệu cho khung ứng dụng: menu theo quyền, huy hiệu, chân sidebar. */
export async function getShellData(actor: Actor): Promise<ShellData> {
  const groups = filterNav(actor.perms);
  const roleLabel = actor.roles.length ? actor.roles.map((r) => roleLabels[r]).join(", ") : "Chưa được gán vai trò";
  const [corrective, alerts] = await Promise.all([correctiveBadge(db, actor), unreadAlertCount(db, actor.id)]);
  return { groups, mobile: mobileItems(groups), badges: { corrective, alerts }, user: { name: actor.name, roleLabel }, foot: null };
}
