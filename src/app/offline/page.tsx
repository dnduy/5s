export const metadata = { title: "Mất kết nối" };

export default function OfflinePage() {
  return (
    <main className="center-page">
      <div className="card auth-card">
        <h3>Đang mất kết nối mạng</h3>
        <p className="hint" style={{ marginTop: 6 }}>
          Dữ liệu chưa đồng bộ vẫn được giữ trên trình duyệt. Khi có mạng, mở lại trang để tiếp tục.
        </p>
      </div>
    </main>
  );
}
