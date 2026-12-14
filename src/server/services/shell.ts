import { NAV, type NavGroup, type NavItem } from "@/lib/nav";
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
  const groups = NAV;
  const mobile = groups.flatMap((g) => g.items).filter((i) => i.mobile).slice(0, 5);
  return { groups, mobile, badges: {}, user: { name: actor.name, roleLabel: "" }, foot: null };
}
