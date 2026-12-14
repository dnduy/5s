import { describe, expect, it } from "vitest";
import { nextSelfAssessmentStatus, selfAssessmentEditable } from "@/server/domain/assessment/self-assessment-state";
import { itemIssues, photoRequired, type ItemRuleInput } from "@/server/domain/assessment/item-rules";

const row = (p: Partial<ItemRuleInput>): ItemRuleInput => ({
  id: "i",
  code: "S11",
  score: 3,
  isNotApplicable: false,
  rootCause: null,
  proposedAction: null,
  photoCount: 0,
  ...p,
});

describe("Trạng thái tự đánh giá", () => {
  it("BR-10 các bước chuyển hợp lệ", () => {
    expect(nextSelfAssessmentStatus("draft", "submit")).toBe("pending_review");
    expect(nextSelfAssessmentStatus("pending_review", "approve")).toBe("approved");
    expect(nextSelfAssessmentStatus("pending_review", "return")).toBe("returned");
    expect(nextSelfAssessmentStatus("returned", "reopen")).toBe("draft");
  });

  it("BR-10 chuyển trái phép trả null", () => {
    expect(nextSelfAssessmentStatus("approved", "return")).toBeNull();
    expect(nextSelfAssessmentStatus("approved", "submit")).toBeNull();
    expect(nextSelfAssessmentStatus("draft", "approve")).toBeNull();
    expect(nextSelfAssessmentStatus("returned", "submit")).toBeNull();
    expect(nextSelfAssessmentStatus("pending_review", "confirm")).toBeNull();
  });

  it("BR-10 chỉ sửa được khi đang chấm hoặc bị trả lại", () => {
    expect(selfAssessmentEditable("draft")).toBe(true);
    expect(selfAssessmentEditable("returned")).toBe(true);
    expect(selfAssessmentEditable("pending_review")).toBe(false);
    expect(selfAssessmentEditable("approved")).toBe(false);
  });
});

describe("Quy tắc dòng chấm", () => {
  it("BR-03 chưa chấm thì chặn nộp, N/A thì không", () => {
    expect(itemIssues([row({ score: null })], 2)).toHaveLength(1);
    expect(itemIssues([row({ score: null, isNotApplicable: true })], 2)).toHaveLength(0);
  });

  it("BR-11 điểm 1 bắt buộc nguyên nhân, đề xuất và ảnh", () => {
    const issues = itemIssues([row({ score: 1 })], 2).map((i) => i.message);
    expect(issues).toEqual([
      "S11: điểm 1 cần ghi nguyên nhân.",
      "S11: điểm 1 cần ghi đề xuất khắc phục.",
      "S11: điểm 1 cần ít nhất 1 ảnh minh chứng.",
    ]);
    expect(itemIssues([row({ score: 1, rootCause: "x", proposedAction: "y", photoCount: 1 })], 2)).toHaveLength(0);
  });

  it("BR-11 điểm 1 vẫn cần ảnh dù ngưỡng ảnh đặt thấp hơn", () => {
    expect(itemIssues([row({ score: 1, rootCause: "x", proposedAction: "y" })], 0)).toHaveLength(1);
  });

  it("BR-12 điểm ≤ ngưỡng bắt buộc ảnh, theo tham số", () => {
    expect(itemIssues([row({ score: 2 })], 2)).toHaveLength(1);
    expect(itemIssues([row({ score: 3 })], 2)).toHaveLength(0);
    expect(itemIssues([row({ score: 3 })], 3)).toHaveLength(1);
    expect(photoRequired(2, 2)).toBe(true);
    expect(photoRequired(4, 2)).toBe(false);
    expect(photoRequired(null, 2)).toBe(false);
  });
});
