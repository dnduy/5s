/**
 * Cấu hình import bộ tiêu chí từ Excel (docs/09 mục 4).
 * Tên sheet và tên cột so khớp sau khi bỏ dấu, bỏ emoji và bỏ phần trong ngoặc,
 * nên "📚 Phòng Học LT" khớp "Phòng học LT" và "Trọng số\n(%)" khớp "Trọng số".
 */
export const criteriaImportConfig = {
  /** Sheet bỏ qua hoàn toàn (sheet Tổng hợp của file gốc tham chiếu sai ô). */
  skipSheets: ["Tổng hợp", "Tổng hợp thí điểm", "Kiểm tra nhanh 5 phút", "Nhật ký 5S"],
  /** Tên sheet (so khớp không phân biệt hoa thường, bỏ dấu, bỏ khoảng trắng thừa) → mã loại khu vực. */
  sheetToAreaType: {
    "Phòng học lý thuyết": "CLASSROOM",
    "Phòng học": "CLASSROOM",
    "Phòng học LT": "CLASSROOM",
    "Lab CNTT": "LAB_IT",
    "Xưởng thực hành": "WORKSHOP",
    "Xưởng": "WORKSHOP",
    "Xưởng — T1-T4": "WORKSHOP",
    "Phòng làm việc": "OFFICE",
    "Văn phòng CV": "OFFICE",
    "Văn phòng": "OFFICE",
    "VP Khoa": "OFFICE",
    "VP Khoa — T1-T4": "OFFICE",
    "Phòng thí nghiệm": "LAB_CHEM",
    "Phòng thí nghiệm (Hóa)": "LAB_CHEM",
    "Kho vật tư": "STORAGE",
    "Khu vực công cộng": "PUBLIC",
    "Lab chăm sóc sắc đẹp": "LAB_BEAUTY",
    "Sân thể chất": "SPORT",
  } as Record<string, string>,
  /**
   * Tên cột chấp nhận cho từng trường (dòng tiêu đề được tìm tự động trong 15 dòng đầu).
   * Tên đứng trước được ưu tiên: sheet có cả "Mã" và "STT" thì lấy cột "Mã".
   */
  columns: {
    code: ["Mã", "Mã tiêu chí", "Ma", "STT"],
    content: ["Nội dung", "Nội dung tiêu chí", "Tiêu chí", "Tiêu chí đánh giá"],
    maxScore: ["Điểm tối đa", "Điểm max"],
    weight: ["Trọng số", "Hệ số"],
    evidenceNote: ["Ghi chú/Bằng chứng", "Ghi chú / Bằng chứng", "Ghi chú", "Bằng chứng"],
  },
  headerSearchRows: 15,
  /** Từ khóa gắn severity `safety` (D4): chỉ là gợi ý, Ban Điều phối duyệt lại. */
  safetyKeywords: [
    "lối thoát hiểm",
    "bình chữa cháy",
    "bảo hộ",
    "hóa chất",
    "msds",
    "tủ hút",
    "an toàn",
    "tai nạn",
    "sự cố",
  ],
  /** Cụm từ gắn `compares_previous` ngoài mã S53. */
  comparesPreviousPhrases: ["so với kỳ trước"],
  comparesPreviousCodes: ["S53"],
} as const;
