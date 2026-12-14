import { requireActor } from "@/server/authz/actor";
import { ChangePasswordForm } from "./form";

export const metadata = { title: "Đổi mật khẩu" };

export default async function ChangePasswordPage() {
  const actor = await requireActor();
  return (
    <main className="center-page">
      <div className="card auth-card">
        <h3>Đổi mật khẩu</h3>
        <p className="hint" style={{ marginBottom: 14 }}>
          {actor.mustChangePassword
            ? "Đây là lần đăng nhập đầu tiên hoặc mật khẩu vừa được đặt lại. Bạn cần đổi mật khẩu để tiếp tục."
            : "Nhập mật khẩu hiện tại và mật khẩu mới."}
        </p>
        <ChangePasswordForm />
      </div>
    </main>
  );
}
