import { PERIOD_TYPES, SEMESTER_PHASES, periodTypeLabels, semesterPhaseLabels } from "@/lib/labels";

export interface CycleInfoDefaults {
  code?: string;
  name?: string;
  periodType?: string;
  startsOn?: string;
  endsOn?: string;
  semesterPhase?: string | null;
  feedbackWindowDays?: number;
  planDueOn?: string | null;
  unitIds?: string[];
}

/** Trường bước 1: thông tin chu kỳ và đơn vị tham gia. */
export function CycleInfoFields({
  d = {},
  units,
}: {
  d?: CycleInfoDefaults;
  units: { id: string; code: string; name: string; type: string }[];
}) {
  const chosen = new Set(d.unitIds ?? units.map((u) => u.id));
  return (
    <>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="code">Mã chu kỳ</label>
          <input id="code" name="code" className="input mono" defaultValue={d.code} placeholder="2026-2027-HK1" />
        </div>
        <div className="field">
          <label htmlFor="name">Tên chu kỳ</label>
          <input id="name" name="name" className="input" defaultValue={d.name} placeholder="Học kỳ 1 năm học 2026-2027" />
        </div>
        <div className="field">
          <label htmlFor="periodType">Loại kỳ</label>
          <select id="periodType" name="periodType" className="input" defaultValue={d.periodType ?? "semester"}>
            {PERIOD_TYPES.map((p) => (
              <option key={p} value={p}>
                {periodTypeLabels[p]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="semesterPhase">Giai đoạn trong học kỳ</label>
          <select id="semesterPhase" name="semesterPhase" className="input" defaultValue={d.semesterPhase ?? ""}>
            <option value="">Không xác định</option>
            {SEMESTER_PHASES.map((p) => (
              <option key={p} value={p}>
                {semesterPhaseLabels[p]}
              </option>
            ))}
          </select>
          <span className="help">Dùng để so sánh theo mùa vụ trong dự báo.</span>
        </div>
        <div className="field">
          <label htmlFor="startsOn">Ngày bắt đầu</label>
          <input id="startsOn" name="startsOn" type="date" className="input" defaultValue={d.startsOn} />
        </div>
        <div className="field">
          <label htmlFor="endsOn">Ngày kết thúc</label>
          <input id="endsOn" name="endsOn" type="date" className="input" defaultValue={d.endsOn} />
        </div>
        <div className="field">
          <label htmlFor="feedbackWindowDays">Số ngày đơn vị được phản hồi kết quả kiểm tra</label>
          <input
            id="feedbackWindowDays"
            name="feedbackWindowDays"
            type="number"
            min={0}
            max={60}
            className="input"
            defaultValue={d.feedbackWindowDays ?? 5}
          />
        </div>
        <div className="field">
          <label htmlFor="planDueOn">Hạn đơn vị nộp kế hoạch 5S (không bắt buộc)</label>
          <input id="planDueOn" name="planDueOn" type="date" className="input" defaultValue={d.planDueOn ?? ""} />
          <p className="small muted">Có hạn thì hệ thống nhắc đơn vị chưa nộp kế hoạch trước hạn và đúng ngày hạn.</p>
        </div>
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, marginTop: 8 }}>
        <legend style={{ fontWeight: 700, marginBottom: 8 }}>Đơn vị tham gia</legend>
        <div className="grid2">
          {units.map((u) => (
            <label key={u.id} className="chk">
              <input type="checkbox" name="unitIds[]" value={u.id} defaultChecked={chosen.has(u.id)} />
              <span>
                <span className="mono">{u.code}</span> {u.name}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
