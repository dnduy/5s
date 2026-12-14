import { redirect } from "next/navigation";
import { getActor } from "@/server/authz/actor";
import { LoginForm } from "./login-form";

export const metadata = { title: "Đăng nhập" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const actor = await getActor();
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  if (actor) redirect(safeNext);
  return (
    <main className="center-page">
      <div className="auth-card">
        <div className="brand" style={{ borderBottom: 0, justifyContent: "center" }}>
          <div className="brand-mark">5S</div>
          <div>
            <b>Quản lý 5S HUEIC</b>
            <span>Trường Cao đẳng Công nghiệp Huế</span>
          </div>
        </div>
        {process.env.APP_DEMO === "true" && (
          <div className="demo-banner">DỮ LIỆU MẪU · Tài khoản mẫu: admin@demo.local / password</div>
        )}
        <div className="card">
          <h3>Đăng nhập</h3>
          <p className="hint" style={{ marginBottom: 14 }}>
            Dùng tài khoản do quản trị hệ thống cấp. Hệ thống không có đăng ký công khai.
          </p>
          <LoginForm next={safeNext} />
        </div>
      </div>
    </main>
  );
}
