import { describe, expect, it } from "vitest";
import { resolveDueOn } from "@/server/domain/corrective/deadline-resolver";
import { isOverdue, nextCorrectiveStatus } from "@/server/domain/corrective/corrective-state";
import { dedupeKey, escalationFor } from "@/server/domain/alerts/escalation-rules";

const dd = { safety: 3, housekeeping: 7 };
const cfg = { remindBeforeDays: 3, escalateAfterDays: [3, 7] };

describe("BR-19 hạn xử lý", () => {
  it("safety +3, housekeeping +7, procurement chờ duyệt", () => {
    expect(resolveDueOn("safety", "2026-12-10", dd)).toBe("2026-12-13");
    expect(resolveDueOn("housekeeping", "2026-12-28", dd)).toBe("2027-01-04");
    expect(resolveDueOn("procurement", "2026-12-10", dd)).toBeNull();
  });
  it("đọc số ngày từ tham số", () => {
    expect(resolveDueOn("safety", "2026-12-10", { safety: 1, housekeeping: 5 })).toBe("2026-12-11");
  });
});

describe("BR-20 trạng thái", () => {
  it("luồng chuẩn và làm lại", () => {
    expect(nextCorrectiveStatus("new", "progress")).toBe("in_progress");
    expect(nextCorrectiveStatus("in_progress", "submit")).toBe("pending_verification");
    expect(nextCorrectiveStatus("pending_verification", "rework")).toBe("rework");
    expect(nextCorrectiveStatus("rework", "progress")).toBe("in_progress");
    expect(nextCorrectiveStatus("pending_verification", "close")).toBe("closed");
  });
  it("không đóng khi chưa gửi phúc tra, không làm gì sau khi đóng", () => {
    expect(nextCorrectiveStatus("in_progress", "close")).toBeNull();
    expect(nextCorrectiveStatus("closed", "progress")).toBeNull();
    expect(nextCorrectiveStatus("closed", "rework")).toBeNull();
  });
  it("cờ quá hạn", () => {
    expect(isOverdue({ status: "in_progress", dueOn: "2026-12-10" }, "2026-12-11")).toBe(true);
    expect(isOverdue({ status: "in_progress", dueOn: "2026-12-10" }, "2026-12-10")).toBe(false);
    expect(isOverdue({ status: "pending_verification", dueOn: "2026-12-10" }, "2026-12-20")).toBe(false);
    expect(isOverdue({ status: "new", dueOn: null }, "2026-12-20")).toBe(false);
  });
});

describe("BR-27 leo thang theo ngày giả lập (hạn D = 20/12)", () => {
  const D = "2026-12-20";
  it("trước D-3 chưa nhắc", () => expect(escalationFor(D, "2026-12-16", cfg)).toBeNull());
  it("D-3 remind gửi Đầu mối", () => {
    const s = escalationFor(D, "2026-12-17", cfg)!;
    expect(s.level).toBe("remind");
    expect(s.recipients).toEqual(["unit_focal"]);
  });
  it("D warning gửi Đầu mối và người phụ trách, chưa gửi Trưởng đơn vị (D6)", () => {
    const s = escalationFor(D, D, cfg)!;
    expect(s.level).toBe("warning");
    expect(s.recipients).not.toContain("unit_head");
  });
  it("D+3 escalated gửi Trưởng đơn vị và Ban Điều phối", () => {
    const s = escalationFor(D, "2026-12-23", cfg)!;
    expect(s.level).toBe("escalated");
    expect(s.stage).toBe("esc3");
    expect(s.recipients).toEqual(expect.arrayContaining(["unit_head", "coordinator"]));
    expect(s.weeklyReport).toBe(false);
  });
  it("D+7 vào báo cáo tuần", () => {
    const s = escalationFor(D, "2026-12-27", cfg)!;
    expect(s.stage).toBe("esc7");
    expect(s.weeklyReport).toBe(true);
  });
  it("dedupe key đổi theo mốc và hạn", () => {
    expect(dedupeKey("overdue_corrective", "x", "esc3", D)).toBe("overdue_corrective:x:esc3:2026-12-20");
    expect(dedupeKey("safety_fail", "x", "now", null)).toBe("safety_fail:x:now:none");
  });
});
