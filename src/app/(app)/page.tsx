import { PageHeader } from "@/components/shell/page-header";
import { requireActor } from "@/server/authz/actor";

export default async function HomePage() {
  const actor = await requireActor();
  return (
    <>
      <PageHeader title="Trang chủ" sub={`Xin chào ${actor.name}`} />
      <div className="card">
        <h3>Nền móng hệ thống đã sẵn sàng</h3>
        <p className="hint">Các chức năng nghiệp vụ được bổ sung theo từng giai đoạn.</p>
      </div>
    </>
  );
}
