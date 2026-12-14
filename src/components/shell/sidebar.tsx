"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavGroup } from "@/lib/nav";
import { NavIcon } from "./icons";
import { SignOutButton } from "./sign-out";

export interface ShellBadges {
  corrective?: number;
  alerts?: number;
}

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function Sidebar({
  groups,
  badges,
  user,
  foot,
}: {
  groups: NavGroup[];
  badges: ShellBadges;
  user: { name: string; roleLabel: string };
  foot?: { title: string; text: string; percent: number } | null;
}) {
  const pathname = usePathname();
  return (
    <aside className="sidebar" aria-label="Menu chính">
      <div className="brand">
        <div className="brand-mark">5S</div>
        <div>
          <b>Quản lý 5S HUEIC</b>
          <span>Trường Cao đẳng Công nghiệp Huế</span>
        </div>
      </div>
      {groups.map((g) => (
        <div key={g.label}>
          <div className="nav-label">{g.label}</div>
          {g.items.map((it) => {
            const count = it.badge ? badges[it.badge] : undefined;
            return (
              <Link
                key={it.href}
                href={it.href}
                className={`nav-btn${isActive(pathname, it.href) ? " active" : ""}`}
                aria-current={isActive(pathname, it.href) ? "page" : undefined}
              >
                <NavIcon name={it.icon} />
                {it.label}
                {count ? <span className={`nav-badge${it.badge === "alerts" ? " amber" : ""}`}>{count}</span> : null}
              </Link>
            );
          })}
        </div>
      ))}
      <div style={{ marginTop: "auto" }}>
        {foot && (
          <div className="side-foot">
            <b>{foot.title}</b>
            <p>{foot.text}</p>
            <div className="progress">
              <i style={{ width: `${Math.max(0, Math.min(100, foot.percent))}%` }} />
            </div>
          </div>
        )}
        <div className="user-chip">
          <div style={{ minWidth: 0, flex: 1 }}>
            <b>{user.name}</b>
            <span>{user.roleLabel}</span>
          </div>
          <SignOutButton />
        </div>
        <Link href="/change-password" className="nav-btn" style={{ fontSize: 12.5, marginTop: 4 }}>
          Đổi mật khẩu
        </Link>
      </div>
    </aside>
  );
}

export function MobileNav({ items, badges }: { items: NavGroup["items"]; badges: ShellBadges }) {
  const pathname = usePathname();
  return (
    <nav className="mobile-nav" aria-label="Menu di động" style={{ gridTemplateColumns: `repeat(${items.length},1fr)` }}>
      {items.map((it) => {
        const count = it.badge ? badges[it.badge] : undefined;
        return (
          <Link key={it.href} href={it.href} className={isActive(pathname, it.href) ? "active" : undefined}>
            <NavIcon name={it.icon} size={20} />
            {it.mobile ?? it.label}
            {count ? (
              <span className="nb" style={it.badge === "alerts" ? { background: "var(--amber)" } : undefined}>
                {count}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
