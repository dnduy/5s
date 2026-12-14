import Link from "next/link";
import { EmailToggle } from "@/components/corrective/alert-ack";
import { PageHeader } from "@/components/shell/page-header";
import { roleLabels } from "@/lib/labels";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { setEmailEnabledAction } from "@/server/actions/alerts";
import { emailConfigured } from "@/server/notify/email";
import { getZaloNotifier } from "@/server/notify/zalo";
import { emailEnabled } from "@/server/services/alerts";

export const metadata = { title: "Tài khoản và thông báo" };

const EMAIL_KINDS = [
  "Cảnh báo quá hạn, sắp đến hạn và lỗi an toàn",
  "Nhắc hạn nộp kế hoạch 5S và hạn tự đánh giá",
  "Việc khắc phục mới được giao cho đơn vị hoặc cho bạn",
  "Kết quả chấm mới: phiếu kiểm tra được công bố, phiếu tự đánh giá được duyệt hoặc trả lại",
  "Báo cáo tuần",
];

export default async function AccountPage() {
  const actor = await requireActor();
  const mail = await emailEnabled(db, actor.id);
  return (
    <>
      <PageHeader title="Tài khoản và thông báo" sub="Thông tin đăng nhập và cách bạn nhận thông báo." />
      <div className="grid-2">
        <div className="card">
          <div className="card-head">
            <h3>Tài khoản</h3>
          </div>
          <dl className="kv">
            <dt>Họ tên</dt>
            <dd>{actor.name}</dd>
            <dt>Email</dt>
            <dd>{actor.email}</dd>
            <dt>Vai trò</dt>
            <dd>{actor.roles.length ? actor.roles.map((r) => roleLabels[r]).join(", ") : "Chưa được gán vai trò"}</dd>
          </dl>
          <p style={{ marginTop: 12 }}>
            <Link href="/change-password" className="btn btn-sm">
              Đổi mật khẩu
            </Link>
          </p>
        </div>
        <div className="card">
          <div className="card-head">
            <h3>Nhận thông báo</h3>
          </div>
          <p className="small" style={{ marginTop: 0 }}>
            Thông báo trong ứng dụng là kênh chính thức và luôn bật. Email là kênh bổ trợ cho các loại sau:
          </p>
          <ul className="small muted" style={{ margin: "6px 0 12px 18px", listStyle: "disc" }}>
            {EMAIL_KINDS.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
          <EmailToggle enabled={mail} run={setEmailEnabledAction} label="Nhận thêm email cho các thông báo trên" />
          {!emailConfigured() && (
            <p className="small muted" style={{ marginTop: 8 }}>
              Hệ thống chưa cấu hình máy chủ gửi email nên hiện chưa gửi email cho ai.
            </p>
          )}
          <p className="small muted" style={{ marginTop: 8 }}>
            Zalo: {getZaloNotifier().enabled ? "đang bật." : "chưa bật (chờ nhà trường quyết định, D10)."}
          </p>
        </div>
      </div>
    </>
  );
}
