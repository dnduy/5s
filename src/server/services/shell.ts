import { filterNav, mobileItems, type NavGroup, type NavItem } from "@/lib/nav";
import { roleLabels } from "@/lib/labels";
import type { Actor } from "@/server/authz/actor";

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
  return { groups, mobile: mobileItems(groups), badges: {}, user: { name: actor.name, roleLabel }, foot: null };
}
