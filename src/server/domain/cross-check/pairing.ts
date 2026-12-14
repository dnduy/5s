// Xếp cặp kiểm tra chéo (BR-16, docs/05 mục 3.2). Hàm thuần: không đọc DB, dễ test.
// Ban Điều phối xem danh sách đề xuất và lý do loại trừ rồi mới lưu.

export interface PairingInspector {
  userId: string;
  name: string;
}

export interface PairingUnit {
  id: string;
  code: string;
  name: string;
  /** Nhóm so sánh chủ đạo của đơn vị (theo loại khu vực nhiều nhất). */
  peerGroup: string | null;
  /** Người của đơn vị này đủ điều kiện chấm (kiểm tra viên đã chứng nhận hoặc Ban Điều phối). */
  inspectors: PairingInspector[];
  /** Đơn vị này có cần được chấm trong đợt không. */
  inspected: boolean;
}

export interface PairingInput {
  units: PairingUnit[];
  /** userId → các đơn vị mà người đó đang phụ trách khu vực, là trưởng đơn vị hoặc đầu mối 5S. */
  responsibleUnits: Record<string, readonly string[]>;
  /** Cặp của kỳ ngay trước: tránh lặp nếu còn lựa chọn khác. */
  previousPairs: readonly { inspectorUnitId: string; inspectedUnitId: string }[];
  /** Người lập lịch: không tự xếp mình chấm đơn vị có quan hệ phụ trách trực tiếp. */
  creatorId: string;
}

export interface ProposedPair {
  inspectedUnitId: string;
  inspectorUnitId: string;
  inspectorUserId: string;
  samePeerGroup: boolean;
  repeatsPrevious: boolean;
  reason: string;
}

export interface PairExclusion {
  inspectedUnitId: string;
  candidateUnitId: string;
  userId?: string;
  reason: string;
}

export interface PairingResult {
  pairs: ProposedPair[];
  exclusions: PairExclusion[];
  unpaired: { inspectedUnitId: string; reason: string }[];
}

/** Lý do một người không được chấm một đơn vị (null = được). Dùng lại khi Ban Điều phối sửa cặp. */
export function inspectorExclusion(
  inspector: { userId: string; unitId: string | null },
  inspectedUnitId: string,
  input: Pick<PairingInput, "responsibleUnits" | "creatorId">,
): string | null {
  if (inspector.unitId === inspectedUnitId) return "Không chấm đơn vị của chính mình.";
  if ((input.responsibleUnits[inspector.userId] ?? []).includes(inspectedUnitId))
    return inspector.userId === input.creatorId
      ? "Người lập lịch có quan hệ phụ trách trực tiếp với đơn vị được chấm."
      : "Đang phụ trách khu vực (hoặc là trưởng đơn vị, đầu mối 5S) của đơn vị được chấm.";
  return null;
}

export function proposeCrossPairs(input: PairingInput): PairingResult {
  const byId = new Map(input.units.map((u) => [u.id, u]));
  const prev = new Set(input.previousPairs.map((p) => `${p.inspectorUnitId}>${p.inspectedUnitId}`));
  const unitLoad = new Map<string, number>();
  const userLoad = new Map<string, number>();
  const exclusions: PairExclusion[] = [];
  const pairs: ProposedPair[] = [];
  const unpaired: PairingResult["unpaired"] = [];

  // Ứng viên hợp lệ cho từng đơn vị được chấm.
  const candidatesOf = (target: PairingUnit) => {
    const out: { unit: PairingUnit; users: PairingInspector[] }[] = [];
    for (const c of input.units) {
      if (c.id === target.id) {
        exclusions.push({ inspectedUnitId: target.id, candidateUnitId: c.id, reason: "Không xếp đơn vị tự chấm mình." });
        continue;
      }
      if (c.inspectors.length === 0) {
        exclusions.push({ inspectedUnitId: target.id, candidateUnitId: c.id, reason: "Đơn vị không có người đủ điều kiện chấm." });
        continue;
      }
      const users = c.inspectors.filter((u) => {
        const why = inspectorExclusion({ userId: u.userId, unitId: c.id }, target.id, input);
        if (why) exclusions.push({ inspectedUnitId: target.id, candidateUnitId: c.id, userId: u.userId, reason: why });
        return !why;
      });
      if (users.length) out.push({ unit: c, users });
    }
    return out;
  };

  const targets = input.units.filter((u) => u.inspected);
  const cands = new Map(targets.map((t) => [t.id, candidatesOf(t)]));
  // Đơn vị ít lựa chọn được xếp trước để không bị bỏ sót.
  const order = [...targets].sort(
    (a, b) => (cands.get(a.id)?.length ?? 0) - (cands.get(b.id)?.length ?? 0) || a.code.localeCompare(b.code),
  );

  for (const target of order) {
    const list = cands.get(target.id) ?? [];
    if (list.length === 0) {
      unpaired.push({ inspectedUnitId: target.id, reason: "Không còn đơn vị nào có người đủ điều kiện chấm." });
      continue;
    }
    const fresh = list.filter((c) => !prev.has(`${c.unit.id}>${target.id}`));
    for (const c of list)
      if (fresh.length && prev.has(`${c.unit.id}>${target.id}`))
        exclusions.push({ inspectedUnitId: target.id, candidateUnitId: c.unit.id, reason: "Đã là cặp chấm ở kỳ ngay trước." });
    const pool = fresh.length ? fresh : list;
    const rank = (c: (typeof list)[number]) =>
      (target.peerGroup && c.unit.peerGroup === target.peerGroup ? 1000 : 0) - (unitLoad.get(c.unit.id) ?? 0) * 10;
    const best = [...pool].sort((a, b) => rank(b) - rank(a) || a.unit.code.localeCompare(b.unit.code))[0]!;
    const user = [...best.users].sort(
      (a, b) => (userLoad.get(a.userId) ?? 0) - (userLoad.get(b.userId) ?? 0) || a.name.localeCompare(b.name, "vi"),
    )[0]!;
    unitLoad.set(best.unit.id, (unitLoad.get(best.unit.id) ?? 0) + 1);
    userLoad.set(user.userId, (userLoad.get(user.userId) ?? 0) + 1);
    const samePeerGroup = !!target.peerGroup && best.unit.peerGroup === target.peerGroup;
    const repeatsPrevious = prev.has(`${best.unit.id}>${target.id}`);
    const reasons = [
      samePeerGroup ? "Cùng nhóm so sánh." : "Không có đơn vị cùng nhóm so sánh còn trống, chọn đơn vị khác nhóm.",
      repeatsPrevious ? "Buộc lặp cặp kỳ trước vì không còn lựa chọn khác." : null,
    ].filter(Boolean);
    pairs.push({
      inspectedUnitId: target.id,
      inspectorUnitId: best.unit.id,
      inspectorUserId: user.userId,
      samePeerGroup,
      repeatsPrevious,
      reason: reasons.join(" "),
    });
  }
  // Giữ thứ tự theo mã đơn vị được chấm để dễ đọc.
  pairs.sort((a, b) => (byId.get(a.inspectedUnitId)?.code ?? "").localeCompare(byId.get(b.inspectedUnitId)?.code ?? ""));
  return { pairs, exclusions, unpaired };
}
