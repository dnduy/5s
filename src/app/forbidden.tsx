import Link from "next/link";

export default function Forbidden() {
  return (
    <div className="center-page">
      <div className="auth-card">
        <h1>Không có quyền truy cập</h1>
        <p className="hint">Bạn không có quyền xem trang này hoặc dữ liệu này thuộc đơn vị khác.</p>
        <Link className="btn btn-primary" href="/">
          Về trang chủ
        </Link>
      </div>
    </div>
  );
}
