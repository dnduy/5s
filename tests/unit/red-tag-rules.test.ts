import { describe, expect, it } from "vitest";
import { isRedTagBacklog, nextRedTagStatus, redTagReviewDue } from "@/server/domain/red-tags/red-tag-rules";

describe("BR-25 trạng thái thẻ đỏ", () => {
  it("tagged → pending_decision → keep | relocate | disposed", () => {
    expect(nextRedTagStatus("tagged", "hold")).toBe("pending_decision");
    expect(nextRedTagStatus("pending_decision", "hold")).toBeNull();
    expect(nextRedTagStatus("pending_decision", "keep")).toBe("keep");
    expect(nextRedTagStatus("pending_decision", "relocate")).toBe("relocate");
    expect(nextRedTagStatus("tagged", "dispose")).toBe("disposed");
  });
  it("đã quyết định thì không đổi nữa", () => {
    for (const s of ["keep", "relocate", "disposed"] as const) {
      expect(nextRedTagStatus(s, "dispose")).toBeNull();
      expect(nextRedTagStatus(s, "hold")).toBeNull();
    }
  });
});

describe("BR-26 hạn xem xét", () => {
  it("chưa chốt (null): không có hạn, không bao giờ tồn đọng", () => {
    expect(redTagReviewDue("2026-12-01", null)).toBeNull();
    expect(isRedTagBacklog({ status: "tagged", taggedOn: "2026-01-01" }, null, "2026-12-14")).toBe(false);
  });
  it("có giá trị: tồn đọng khi qua mốc và còn mở", () => {
    const t = { status: "tagged" as const, taggedOn: "2026-12-01" };
    expect(redTagReviewDue(t.taggedOn, 7)).toBe("2026-12-08");
    expect(isRedTagBacklog(t, 7, "2026-12-08")).toBe(false);
    expect(isRedTagBacklog(t, 7, "2026-12-09")).toBe(true);
    expect(isRedTagBacklog({ ...t, status: "disposed" }, 7, "2026-12-30")).toBe(false);
  });
});
