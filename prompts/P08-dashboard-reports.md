# P08 - Bảng điều khiển, xếp hạng, đóng kỳ, báo cáo (M10, Quy trình 7)

**Phụ thuộc:** P07. **Đọc:** BR-17, BR-32, BR-33, docs/06 mục 2 và 5, D1, D7, D9.

## Prompt

```
Thực hiện giai đoạn P08 (M10) theo AGENTS.md. Chỉ xếp hạng trong cùng peer_group (BR-32).
Đóng kỳ không đảo ngược, xác nhận 2 bước (BR-33). Điểm chính thức chọn theo BR-17 và
tham số official_score_source. Trình bày kế hoạch trước.
```

## Việc cần làm

1. `resolveOfficialAssessment(areaId, cycleId)` theo BR-17 (đọc `official_score_source`).
2. Service `closeCycle` (một transaction): khóa phiếu, gắn `is_official`, tính xếp hạng theo peer_group, lưu bảng `cycle_results` (đã định nghĩa ở docs/03 mục 4), lập danh sách `needs_improvement`, phát sự kiện `CycleClosed`.
3. Cập nhật `PreviousPeriodResolver` (P03) dùng dữ liệu `is_official` thật.
4. Dashboard theo docs/06 mục 2:
   - Đơn vị: điểm kỳ hiện tại theo khu vực, điểm theo S1-S5, việc quá hạn/sắp hạn, vị trí trong peer_group (khối dự báo để chỗ trống, P11 điền).
   - Ban Điều phối / Lãnh đạo: tiến độ nộp, bản đồ nhiệt đơn vị × kỳ, cảnh báo an toàn mở, chênh lệch tự đánh giá - kiểm tra, top lỗi lặp, widget "Khu vực rủi ro cao" (xưởng + PTN, nhấn mạnh Khoa Nhiệt).
5. Báo cáo:
   - Excel: bảng điểm kỳ, xếp hạng theo nhóm, danh sách khắc phục, thẻ đỏ.
   - PDF: báo cáo tổng kết kỳ (điểm, xếp loại, điểm mạnh, cần cải thiện, quá hạn, thẻ đỏ tồn đọng).
   - Cấu trúc export dạng class riêng để sau thay bằng template mẫu nhà trường (D9).
6. So sánh với học kỳ trước và cùng giai đoạn học kỳ trước (dùng `semester_phase`).

## Nghiệm thu

- [ ] Test BR-17, BR-32, BR-33 (đóng kỳ xong không sửa phiếu được; đóng 2 lần bị chặn).
- [ ] `scripts/seed-demo.ts` tạo 6 kỳ mẫu đã đóng; dashboard hiển thị xu hướng 6 kỳ.
- [ ] File Excel/PDF mở được, tiếng Việt có dấu đúng font.
- [ ] Kịch bản UAT bước 7-8 chạy được.
