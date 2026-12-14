import { redirect } from "next/navigation";
import { MobileNav, Sidebar } from "@/components/shell/sidebar";
import { requireActor } from "@/server/authz/actor";
import { getShellData } from "@/server/services/shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  if (actor.mustChangePassword) redirect("/change-password");
  const shell = await getShellData(actor);
  return (
    <div className="app">
      <Sidebar groups={shell.groups} badges={shell.badges} user={shell.user} foot={shell.foot} />
      <main className="main" id="noi-dung">
        {process.env.APP_DEMO === "true" && (
          <div className="demo-banner" role="note">
            DỮ LIỆU MẪU · Hệ thống đang chạy với dữ liệu minh họa, không phải số liệu chính thức của nhà trường.
          </div>
        )}
        {children}
      </main>
      <MobileNav items={shell.mobile} badges={shell.badges} />
    </div>
  );
}
