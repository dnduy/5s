import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { CycleInfoFields } from "@/components/cycles/cycle-info-fields";
import { WizardSteps } from "@/components/cycles/wizard-steps";
import { db } from "@/server/db";
import { requirePagePerm } from "@/server/authz/guard";
import { createCycleAction } from "@/server/actions/cycles";
import { listUnits } from "@/server/services/units";

export const metadata = { title: "Tạo chu kỳ" };

export default async function NewCyclePage() {
  const actor = await requirePagePerm("cycles.manage");
  const units = await listUnits(db, actor);
  return (
    <>
      <PageHeader title="Tạo chu kỳ 5S" sub="Bước 1: thông tin chu kỳ và đơn vị tham gia. Chu kỳ ở trạng thái chuẩn bị đến khi bạn bấm Mở chu kỳ." />
      <WizardSteps step={1} />
      <div className="card">
        <ActionForm action={createCycleAction} submitLabel="Lưu và sang bước 2">
          <CycleInfoFields units={units} />
        </ActionForm>
      </div>
    </>
  );
}
