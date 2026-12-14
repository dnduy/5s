# P04 - Engine tính điểm và Tự đánh giá (M5, Quy trình 3)

**Phụ thuộc:** P03. **Đọc kỹ:** BR-01 đến BR-07, BR-10 đến BR-12, docs/06 mục 3 (màn hình chấm).
> Đây là giai đoạn quan trọng nhất. Nếu công cụ hay bị tràn ngữ cảnh, chia làm 2 phiên: **P04a** (engine + test) và **P04b** (UI + luồng).

## Prompt

```
Thực hiện giai đoạn P04 theo AGENTS.md. Làm theo thứ tự: (a) score-calculator.ts + classification.ts
thuần TypeScript với unit test đầy đủ cho BR-01..BR-07 TRƯỚC, (b) sau đó mới làm UI tự đánh giá
mobile-first theo docs/06 mục 3 và luồng trạng thái BR-10. Trình bày kế hoạch trước.
```

## P04a - Engine (không phụ thuộc HTTP)

1. `src/server/domain/scoring/score-calculator.ts` (không import db/next, dùng được cả ở client):
   - `calculateScore(items: ItemScore[]): number | null` theo BR-03 (loại N/A khỏi tử và mẫu; rỗng thì null).
   - `calculateByGroup(items): Record<FiveS, number | null>`: điểm từng nhóm S1..S5, dùng cho dự báo và báo cáo.
   - `type ItemScore = { score: 1|2|3|4|null; isNotApplicable: boolean; weight: number; maxScore: number; group: FiveS }`.
   - Dùng phép tính số thực rồi làm tròn 2 chữ số ở cuối (`Math.round(x*100)/100`); test các ca dễ sai số dấu phẩy động.
2. `classify(score: number, thresholds): Classification` trong `classification.ts` theo BR-04.
3. Unit test: tối thiểu các ca trong docs/08 mục 2 "Engine tính điểm", bao gồm ca **(4, 2, N/A) → 75,00**.

## P04b - Tự đánh giá

1. Schema + migration: `assessments`, `assessment_items`, `assessment_item_media`. pgEnum: `assessment_kind`, `self_assessment_status`.
2. Service `createSelfAssessment(actor, cycleId, areaId)`: lấy set từ `cycle_criteria_sets`; tạo đủ dòng; áp **N/A tự động** cho tiêu chí `compares_previous` khi `PreviousPeriodResolver` trả false (BR-05, `na_auto = true`, khóa trên UI).
3. Client component `components/assessment/assessment-form.tsx` (dùng lại cho phiếu kiểm tra ở P05) đúng mockup docs/06 mục 3: tab S1-S5, nút điểm lớn, nút "Không áp dụng", chụp ảnh, ghi chú; **điểm dự kiến sticky cập nhật realtime** (BR-06); tự lưu nháp từng dòng qua Server Action `saveAssessmentItem` (debounce 800ms, optimistic UI); bắt buộc nguyên nhân + đề xuất + ảnh khi điểm 1 (BR-11); bắt buộc ảnh khi điểm ≤ ngưỡng (BR-12).
4. Luồng BR-10 (service + action): `confirmByUnitHead` → `submitSelfAssessment` (khóa) → `reviewSelfAssessment` (duyệt hoặc trả lại kèm lý do + hạn) → mở lại khi trả lại.
5. Phát sự kiện domain (bus đồng bộ, docs/02 mục 3.11) `AssessmentItemScored` mỗi khi lưu dòng (P06 dùng cho cảnh báo an toàn) và `SelfAssessmentApproved` (P06 dùng để sinh khắc phục).
6. Hàng đợi duyệt cho coordinator: lọc theo đơn vị, loại khu vực; xem phiếu dạng chỉ đọc kèm ảnh.
7. Phần kết luận cuối phiếu: điểm mạnh, điểm cần cải thiện.

## Nghiệm thu

- [ ] Toàn bộ test engine xanh; ca (4, 2, N/A) ra 75,00.
- [ ] Test BR-05, BR-10, BR-11, BR-12; phiếu đã nộp không sửa được (cả qua request trực tiếp).
- [ ] UI chấm trên 375px: chấm xong 16 tiêu chí không phải cuộn ngang; ảnh nén < 500KB.
- [ ] Phiếu lưu `criteria_set_id`; test BR-07.
