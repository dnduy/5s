# 08. Kiểm thử và tiêu chí nghiệm thu

## 1. Yêu cầu chung

- Framework: **Vitest** (project `unit` cho `src/server/domain`, project `integration` chạy trên Postgres thật: Docker local hoặc nhánh Neon `test` reset trước mỗi lần chạy). **Playwright** cho e2e.
- Không dùng SQLite thay Postgres (khác enum, trigger, jsonb).
- `pnpm test` phải xanh 100% trước khi kết thúc mỗi giai đoạn.
- Tên test ghi mã quy tắc: `it('BR-21 không cho người của đơn vị thực hiện đóng việc khắc phục')`.
- Có hàm tạo dữ liệu test (`tests/factories/*.ts`) cho mọi bảng nghiệp vụ.
- Có `scripts/seed-demo.ts` tạo dữ liệu 6 kỳ mẫu (cờ `is_demo`) để test dashboard và dự báo.

## 2. Test bắt buộc theo nhóm (tối thiểu)

### Engine tính điểm (Unit)
- BR-03: phiếu toàn điểm 4 → 100; có trọng số khác nhau → ra đúng giá trị tính tay (ít nhất 3 bộ dữ liệu).
- BR-02/03: N/A bị loại khỏi tử số và mẫu số. Ví dụ: 3 tiêu chí trọng số 1, điểm (4, 2, N/A) → (4+2)/(4+4) × 100 = **75,00**. **Không được ra 50.**
- BR-04: biên 89,99 / 90 / 74,99 / 75 / 59,99 / 60.
- BR-05: S53 tự N/A ở kỳ đầu, không tự N/A ở kỳ thứ 2.
- BR-07: đổi trọng số ở phiên bản mới, điểm kỳ cũ không đổi.

### Luồng nghiệp vụ (Integration)
- BR-10: các bước chuyển trạng thái tự đánh giá hợp lệ; chuyển trái phép trả lỗi.
- BR-11/12: nộp bị chặn khi score = 1 thiếu nguyên nhân hoặc ảnh.
- BR-13: phiếu kiểm tra không sửa được phiếu tự đánh giá.
- BR-14: cờ chênh lệch khi |Δ| ≥ 2.
- BR-18/19: tự sinh khắc phục đúng severity, đúng hạn (3 ngày / 7 ngày / null + chờ duyệt).
- BR-20/21/22: vòng đời khắc phục; đơn vị không tự đóng được; đóng bắt buộc có ảnh sau + ngày hoàn thành; làm lại thì return_count tăng.
- BR-23: tách quyền chấm/duyệt/đóng cho cùng khu vực, cùng kỳ.
- BR-16: xếp cặp chéo không tự chấm mình, không chấm đơn vị mình phụ trách.
- BR-26: red_tag_review_days = null thì không sinh cảnh báo tồn đọng.
- BR-27/28/30: chạy AlertSweep 2 lần cùng ngày không sinh trùng; leo thang đúng mốc 3/7 ngày; cảnh báo chưa đọc vẫn tính là chưa xử lý.
- BR-29.5: lưu dòng chấm an toàn = 1 thì sinh `safety_fail` ngay.
- BR-32: xếp hạng chỉ trong cùng peer_group.
- BR-33: đóng kỳ khóa phiếu, gắn is_official đúng nguồn BR-17.
- BR-35: không update/delete được audit_logs.
- Phạm vi dữ liệu: unit_focal của đơn vị A truy cập URL phiếu của đơn vị B thì ra 403.

### Dự báo (Unit)
- 82, 78, 74 → 70,0 ± CI; n = 2; chuỗi phẳng → CI = min_ci; kẹp [0, 100].
- Dự báo từng nhóm S: S3 tụt 2 kỳ liên tiếp thì có cảnh báo dù điểm tổng ≥ 75.

## 3. Nghiệm thu chức năng (UAT) - kịch bản end-to-end

Agent phải viết file `docs/uat-checklist.md` (tick được) dựa trên kịch bản sau, một integration test `end-to-end-cycle.test.ts` chạy đủ luồng ở tầng service, và một Playwright e2e cho bước 3-6 trên giao diện mobile (375px):

1. Ban Điều phối tạo chu kỳ HK1, chốt 9 bộ tiêu chí, giao lịch cho 9 đơn vị.
2. Khoa Nhiệt lập kế hoạch, Trưởng khoa duyệt.
3. Đầu mối Khoa Nhiệt tự đánh giá Phòng thí nghiệm Hóa: 1 tiêu chí an toàn chấm 1 (có ảnh, nguyên nhân); nộp; Ban Điều phối duyệt.
4. Ngay lúc lưu tiêu chí an toàn: có cảnh báo `safety_fail`; yêu cầu khắc phục severity `safety`, hạn +3 ngày.
5. Hết hạn mà chưa xử lý: ngày +3 có `warning`, ngày +6 có `escalated` tới Trưởng khoa + Ban Điều phối.
6. Đơn vị upload ảnh sau, gửi xác nhận; kiểm tra viên Yêu cầu làm lại; đơn vị làm lại; Ban Điều phối đóng (Đạt).
7. Kiểm tra định kỳ, công bố; đơn vị gửi ý kiến phản hồi; điểm không đổi.
8. Đóng kỳ; xếp hạng nhóm `lab`; xuất báo cáo tổng kết Excel + PDF.
9. Tạo chu kỳ HK2: S53 không còn tự N/A; dashboard đơn vị có dự báo.

## 4. Tiêu chí hoàn thành dự án (Definition of Done)

- [ ] Toàn bộ module P0 chạy được trên mobile (Chrome Android, Safari iOS) và desktop.
- [ ] 36 quy tắc BR-01..BR-36 đều có ít nhất 1 test, trừ quy tắc chỉ thuần UI (ghi rõ trong `docs/br-coverage.md`).
- [ ] `pnpm db:reset` (APP_DEMO=true) tạo đủ cơ cấu 9 đơn vị, 9 loại khu vực, tài khoản mẫu cho 7 vai trò.
- [ ] Import checklist từ Excel tạo đủ 152 tiêu chí (khi có file thật).
- [ ] Audit đầy đủ cho các thao tác tại BR-34.
- [ ] Hướng dẫn triển khai `docs/deploy.md` và hướng dẫn sử dụng theo vai trò `docs/user-guide/*.md`.
