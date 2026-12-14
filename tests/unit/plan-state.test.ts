import { describe, expect, it } from "vitest";
import { nextPlanStatus, planEditable } from "@/server/domain/plans/plan-state";

describe("Trạng thái kế hoạch đơn vị (Quy trình 2)", () => {
  it("draft/returned → submitted → approved hoặc returned", () => {
    expect(nextPlanStatus("draft", "submit")).toBe("submitted");
    expect(nextPlanStatus("returned", "submit")).toBe("submitted");
    expect(nextPlanStatus("submitted", "approve")).toBe("approved");
    expect(nextPlanStatus("submitted", "return")).toBe("returned");
  });
  it("chuyển sai trạng thái bị từ chối", () => {
    expect(nextPlanStatus("draft", "approve")).toBeNull();
    expect(nextPlanStatus("approved", "submit")).toBeNull();
    expect(nextPlanStatus("approved", "return")).toBeNull();
    expect(nextPlanStatus("submitted", "submit")).toBeNull();
  });
  it("chỉ sửa được khi đang lập hoặc bị trả lại", () => {
    expect(planEditable("draft")).toBe(true);
    expect(planEditable("returned")).toBe(true);
    expect(planEditable("submitted")).toBe(false);
    expect(planEditable("approved")).toBe(false);
  });
});
