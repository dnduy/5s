import {
  Bell,
  BookOpen,
  CalendarRange,
  ClipboardCheck,
  ClipboardList,
  FileBarChart,
  GraduationCap,
  History,
  LayoutDashboard,
  ListChecks,
  MapPin,
  Settings,
  Shield,
  Tag,
  TrendingUp,
  Users,
  Wrench,
  Building2,
  NotebookPen,
  Search,
  type LucideIcon,
} from "lucide-react";

export const ICONS: Record<string, LucideIcon> = {
  "layout-dashboard": LayoutDashboard,
  "list-checks": ListChecks,
  "clipboard-check": ClipboardCheck,
  "clipboard-list": ClipboardList,
  wrench: Wrench,
  tag: Tag,
  "trending-up": TrendingUp,
  bell: Bell,
  "book-open": BookOpen,
  "graduation-cap": GraduationCap,
  "file-bar-chart": FileBarChart,
  calendar: CalendarRange,
  users: Users,
  building: Building2,
  "map-pin": MapPin,
  settings: Settings,
  shield: Shield,
  history: History,
  notebook: NotebookPen,
  search: Search,
};

export function NavIcon({ name, size = 18 }: { name: string; size?: number }) {
  const Icon = ICONS[name] ?? LayoutDashboard;
  return <Icon width={size} height={size} strokeWidth={2} aria-hidden />;
}
