import { describe, expect, it } from "vitest";
import { criteriaImportConfig as cfg } from "@/config/criteria-import";
import {
  criteriaCountWarning,
  inferComparesPrevious,
  inferGroup,
  inferSeverity,
  normalizeLegacyScore,
  normalizeText,
} from "@/server/domain/criteria/infer";
import { buildDemoCriteria, groupCounts } from "@/server/seed/demo-criteria";
import { AREA_TYPES } from "@/server/seed/org";

const opts = { codes: cfg.comparesPreviousCodes, phrases: cfg.comparesPreviousPhrases };

describe("Suy luận khi import tiêu chí (docs/09 mục 4)", () => {
  it("nhóm S lấy từ ký tự thứ 2 của mã", () => {
    expect(inferGroup("S11")).toBe("S1");
    expect(inferGroup(" s53 ")).toBe("S5");
    expect(inferGroup("S6")).toBeNull();
    expect(inferGroup("S61")).toBeNull();
    expect(inferGroup("Tổng")).toBeNull();
  });

  it("BR-05 compares_previous khi mã S53 hoặc nội dung có cụm so với kỳ trước", () => {
    expect(inferComparesPrevious("S53", "Duy trì", opts)).toBe(true);
    expect(inferComparesPrevious("S54", "Điểm cải thiện SO VỚI KỲ TRƯỚC", opts)).toBe(true);
    expect(inferComparesPrevious("S51", "Dọn mặt bàn", opts)).toBe(false);
  });

  it("D4 severity safety theo từ khóa, không phân biệt dấu và hoa thường", () => {
    expect(inferSeverity("Lối thoát hiểm thông thoáng", cfg.safetyKeywords).severity).toBe("safety");
    expect(inferSeverity("Đặt phiếu MSDS tại chỗ", cfg.safetyKeywords).matched).toContain("msds");
    expect(inferSeverity("Mang đồ BẢO HỘ", cfg.safetyKeywords).severity).toBe("safety");
    expect(inferSeverity("Bàn ghế xếp đúng sơ đồ", cfg.safetyKeywords).severity).toBe("housekeeping");
  });

  it("BR-02 điểm cũ 0 hoặc ô trống chuyển thành N/A, không có điểm 0", () => {
    expect(normalizeLegacyScore(0)).toEqual({ na: true });
    expect(normalizeLegacyScore("")).toEqual({ na: true });
    expect(normalizeLegacyScore(null)).toEqual({ na: true });
    expect(normalizeLegacyScore(3)).toEqual({ na: false, score: 3 });
    expect(normalizeLegacyScore("4")).toEqual({ na: false, score: 4 });
    expect(normalizeLegacyScore(5)).toHaveProperty("error");
  });

  it("BR-09 cảnh báo khi vượt 40 tiêu chí, không cảnh báo ở 16-40", () => {
    expect(criteriaCountWarning(20)).toBeNull();
    expect(criteriaCountWarning(40)).toBeNull();
    expect(criteriaCountWarning(41)).toMatch(/BR-09/);
  });

  it("normalizeText bỏ dấu tiếng Việt", () => {
    expect(normalizeText("  Phòng   Thí nghiệm ")).toBe("phong thi nghiem");
    expect(normalizeText("Đầu mối")).toBe("dau moi");
  });
});

describe("Tiêu chí DỮ LIỆU MẪU", () => {
  it("chia nhóm đúng tổng", () => {
    expect(Object.values(groupCounts(16)).reduce((a, b) => a + b)).toBe(16);
    expect(Object.values(groupCounts(20))).toEqual([4, 4, 4, 4, 4]);
  });

  it("9 loại khu vực đủ 152 tiêu chí, mỗi bộ đúng 1 S53 so với kỳ trước, nhãn [DỮ LIỆU MẪU]", () => {
    let total = 0;
    for (const t of AREA_TYPES) {
      const list = buildDemoCriteria(t.code, t.expected);
      total += list.length;
      expect(list, t.code).toHaveLength(t.expected);
      expect(new Set(list.map((c) => c.code)).size).toBe(list.length);
      expect(list.filter((c) => c.comparesPrevious).map((c) => c.code)).toEqual(["S53"]);
      expect(list.every((c) => c.content.startsWith("[DỮ LIỆU MẪU]"))).toBe(true);
      expect(list.every((c) => inferGroup(c.code) === c.group)).toBe(true);
    }
    expect(total).toBe(152);
    expect(buildDemoCriteria("WORKSHOP", 20).some((c) => c.defaultSeverity === "safety")).toBe(true);
    expect(buildDemoCriteria("LAB_CHEM", 16).some((c) => c.defaultSeverity === "safety")).toBe(true);
  });
});
