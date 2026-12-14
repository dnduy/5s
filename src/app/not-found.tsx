import Link from "next/link";

export default function NotFound() {
  return (
    <div className="center-page">
      <div className="auth-card">
        <h1>Không tìm thấy</h1>
        <p className="hint">Trang hoặc dữ liệu bạn tìm không tồn tại.</p>
        <Link className="btn btn-primary" href="/">
          Về trang chủ
        </Link>
      </div>
    </div>
  );
}
