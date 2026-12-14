import { describe, expect, it } from "vitest";
import { inspectorExclusion, proposeCrossPairs, type PairingUnit } from "@/server/domain/cross-check/pairing";

const groups = ["workshop", "workshop", "workshop", "office", "office", "office", "lab", "lab", "public"];
const units: PairingUnit[] = groups.map((g, i) => ({
  id: `u${i + 1}`,
  code: `DV${i + 1}`,
  name: `Đơn vị ${i + 1}`,
  peerGroup: g,
  inspectors: i === 8 ? [] : [{ userId: `kt${i + 1}`, name: `Kiểm tra viên ${i + 1}` }],
  inspected: true,
}));

describe("Xếp cặp kiểm tra chéo (BR-16)", () => {
  it("9 đơn vị: đủ cặp, không cặp tự chấm, có lý do loại trừ", () => {
    const r = proposeCrossPairs({ units, responsibleUnits: {}, previousPairs: [], creatorId: "coord" });
    expect(r.pairs).toHaveLength(9);
    expect(r.unpaired).toHaveLength(0);
    for (const p of r.pairs) expect(p.inspectorUnitId).not.toBe(p.inspectedUnitId);
    expect(r.exclusions.some((e) => e.reason.includes("tự chấm"))).toBe(true);
    expect(r.exclusions.some((e) => e.candidateUnitId === "u9" && e.reason.includes("không có người"))).toBe(true);
  });

  it("ưu tiên cùng nhóm so sánh", () => {
    const r = proposeCrossPairs({ units, responsibleUnits: {}, previousPairs: [], creatorId: "coord" });
    const p1 = r.pairs.find((p) => p.inspectedUnitId === "u1")!;
    expect(["u2", "u3"]).toContain(p1.inspectorUnitId);
    expect(p1.samePeerGroup).toBe(true);
    // Nhóm "public" chỉ có một đơn vị: phải chọn khác nhóm và ghi lý do.
    const p9 = r.pairs.find((p) => p.inspectedUnitId === "u9")!;
    expect(p9.samePeerGroup).toBe(false);
    expect(p9.reason).toContain("khác nhóm");
  });

  it("loại người đang phụ trách khu vực của đơn vị được chấm", () => {
    const r = proposeCrossPairs({ units, responsibleUnits: { kt2: ["u1"] }, previousPairs: [], creatorId: "coord" });
    expect(r.pairs.find((p) => p.inspectedUnitId === "u1")!.inspectorUserId).not.toBe("kt2");
    expect(r.exclusions.some((e) => e.userId === "kt2" && e.inspectedUnitId === "u1")).toBe(true);
  });

  it("tránh lặp cặp kỳ trước nếu còn lựa chọn; chỉ còn một lựa chọn thì lặp và ghi rõ", () => {
    const prev = [
      { inspectorUnitId: "u2", inspectedUnitId: "u1" },
      { inspectorUnitId: "u3", inspectedUnitId: "u1" },
    ];
    const r = proposeCrossPairs({ units, responsibleUnits: {}, previousPairs: prev, creatorId: "coord" });
    const p1 = r.pairs.find((p) => p.inspectedUnitId === "u1")!;
    expect(["u2", "u3"]).not.toContain(p1.inspectorUnitId);
    expect(r.exclusions.some((e) => e.reason.includes("kỳ ngay trước"))).toBe(true);

    const two: PairingUnit[] = [units[0]!, units[1]!];
    const forced = proposeCrossPairs({
      units: two,
      responsibleUnits: {},
      previousPairs: [{ inspectorUnitId: "u2", inspectedUnitId: "u1" }],
      creatorId: "coord",
    });
    expect(forced.pairs.find((p) => p.inspectedUnitId === "u1")!.repeatsPrevious).toBe(true);
  });

  it("không có ai đủ điều kiện thì báo chưa xếp được", () => {
    const lone: PairingUnit[] = [
      { ...units[0]!, inspectors: [] },
      { ...units[1]!, inspectors: [] },
    ];
    const r = proposeCrossPairs({ units: lone, responsibleUnits: {}, previousPairs: [], creatorId: "coord" });
    expect(r.pairs).toHaveLength(0);
    expect(r.unpaired).toHaveLength(2);
  });

  it("người lập lịch không tự xếp mình chấm đơn vị mình phụ trách", () => {
    expect(inspectorExclusion({ userId: "coord", unitId: "u5" }, "u1", { responsibleUnits: { coord: ["u1"] }, creatorId: "coord" })).toContain(
      "Người lập lịch",
    );
    expect(inspectorExclusion({ userId: "kt5", unitId: "u5" }, "u5", { responsibleUnits: {}, creatorId: "coord" })).toContain("chính mình");
    expect(inspectorExclusion({ userId: "kt5", unitId: "u5" }, "u1", { responsibleUnits: {}, creatorId: "coord" })).toBeNull();
  });

  it("chia tải: không đơn vị nào chấm quá 2 đơn vị khi có 8 đơn vị chấm", () => {
    const r = proposeCrossPairs({ units, responsibleUnits: {}, previousPairs: [], creatorId: "coord" });
    const load = new Map<string, number>();
    for (const p of r.pairs) load.set(p.inspectorUnitId, (load.get(p.inspectorUnitId) ?? 0) + 1);
    expect(Math.max(...load.values())).toBeLessThanOrEqual(2);
  });
});
