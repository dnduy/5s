import { describe, expect, it } from "vitest";
import { planReminderStage } from "@/server/jobs/deadline-reminders";
import { pickOfficial, type OfficialCandidate } from "@/server/domain/results/official";
import { rankByPeerGroup } from "@/server/domain/results/ranking";
import { comparisonCycles, phaseOf, semesterOf } from "@/server/domain/results/semester";

const gs = (v: number | null) => ({ S1: v, S2: v, S3: v, S4: v, S5: v });
const c = (p: Partial<OfficialCandidate> & Pick<OfficialCandidate, "id">): OfficialCandidate => ({
  kind: "self",
  inspectionType: null,
  status: "approved",
  at: "2026-01-01T00:00:00Z",
  score: 70,
  ...p,
});

describe("BR-17 điểm chính thức", () => {
  const self = c({ id: "self" });
  const periodicOld = c({ id: "p1", kind: "inspection", inspectionType: "periodic", status: "published", at: "2026-01-05T00:00:00Z" });
  const crossNew = c({ id: "x1", kind: "inspection", inspectionType: "cross", status: "has_feedback", at: "2026-01-09T00:00:00Z" });
  const surprise = c({ id: "s1", kind: "inspection", inspectionType: "surprise", status: "published", at: "2026-02-01T00:00:00Z" });
  const draftInsp = c({ id: "d1", kind: "inspection", inspectionType: "periodic", status: "in_progress", at: "2026-03-01T00:00:00Z" });

  it("ưu tiên kiểm tra định kỳ/chéo công bố mới nhất, bỏ qua đột xuất và phiếu chưa công bố", () => {
    expect(pickOfficial([self, periodicOld, crossNew, surprise, draftInsp], "inspection_then_self")?.id).toBe("x1");
  });
  it("không có kiểm tra thì lấy tự đánh giá đã duyệt; chưa duyệt thì không có", () => {
    expect(pickOfficial([self, surprise], "inspection_then_self")?.id).toBe("self");
    expect(pickOfficial([c({ id: "s", status: "pending_review" })], "inspection_then_self")).toBeNull();
  });
  it("self_only bỏ qua phiếu kiểm tra; phiếu không có điểm không được chọn", () => {
    expect(pickOfficial([self, crossNew], "self_only")?.id).toBe("self");
    expect(pickOfficial([c({ id: "n", score: null })], "self_only")).toBeNull();
  });
});

describe("BR-32 xếp hạng theo nhóm", () => {
  it("điểm đơn vị là trung bình khu vực trong nhóm, xếp hạng riêng từng nhóm, đồng hạng kiểu 1-2-2-4", () => {
    const rows = [
      { unitId: "A", areaId: "a1", peerGroup: "workshop", score: 80, groupScores: gs(80) },
      { unitId: "A", areaId: "a2", peerGroup: "workshop", score: 60, groupScores: gs(60) },
      { unitId: "B", areaId: "b1", peerGroup: "workshop", score: 70, groupScores: gs(70) },
      { unitId: "C", areaId: "c1", peerGroup: "workshop", score: 90, groupScores: gs(null) },
      { unitId: "D", areaId: "d1", peerGroup: "workshop", score: 60, groupScores: gs(60) },
      { unitId: "A", areaId: "a3", peerGroup: "office", score: 50, groupScores: gs(50) },
      { unitId: "E", areaId: "e1", peerGroup: "office", score: null, groupScores: gs(null) },
    ];
    const r = rankByPeerGroup(rows);
    const w = r.filter((x) => x.peerGroup === "workshop").map((x) => [x.unitId, x.score, x.rank]);
    expect(w).toEqual([
      ["C", 90, 1],
      ["A", 70, 2],
      ["B", 70, 2],
      ["D", 60, 4],
    ]);
    const o = r.filter((x) => x.peerGroup === "office");
    expect(o.find((x) => x.unitId === "A")?.rank).toBe(1);
    expect(o.find((x) => x.unitId === "E")?.rank).toBeNull();
    expect(o[0]!.rankOf).toBe(1);
    expect(r.find((x) => x.unitId === "C")!.groupScores.S1).toBeNull();
  });
});

describe("So sánh học kỳ", () => {
  it("xác định học kỳ và giai đoạn theo tháng", () => {
    expect(semesterOf("2026-09-10")).toEqual({ year: 2026, term: 1 });
    expect(semesterOf("2027-01-10")).toEqual({ year: 2026, term: 1 });
    expect(semesterOf("2027-03-10")).toEqual({ year: 2026, term: 2 });
    expect(phaseOf("2026-09-01")).toBe("early");
    expect(phaseOf("2026-11-01")).toBe("mid");
    expect(phaseOf("2027-01-05")).toBe("late");
  });
  it("tìm kỳ liền trước, kỳ cuối học kỳ trước và kỳ cùng giai đoạn học kỳ trước", () => {
    const cy = (id: string, startsOn: string, semesterPhase: "early" | "mid" | "late" | null = null) => ({ id, startsOn, semesterPhase });
    const closed = [cy("a", "2026-03-01", "early"), cy("b", "2026-04-01", "mid"), cy("c", "2026-05-01", "late"), cy("d", "2026-09-01", "early")];
    const r = comparisonCycles(cy("e", "2026-10-15", "mid"), closed);
    expect(r.previous?.id).toBe("d");
    expect(r.previousSemester?.id).toBe("c");
    expect(r.samePhasePreviousSemester?.id).toBe("b");
  });
});


describe("Mốc nhắc hạn nộp kế hoạch (P09)", () => {
  it("trước hạn trong khoảng nhắc, đúng ngày, sau hạn", () => {
    expect(planReminderStage("2026-12-20", "2026-12-16", 3)).toBeNull();
    expect(planReminderStage("2026-12-20", "2026-12-17", 3)).toBe("before");
    expect(planReminderStage("2026-12-20", "2026-12-20", 3)).toBe("due");
    expect(planReminderStage("2026-12-20", "2026-12-21", 3)).toBe("overdue");
  });
});
