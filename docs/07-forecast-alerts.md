# 07. Dự báo và cảnh báo (M11)

> Phần cảnh báo quá hạn và cảnh báo an toàn (BR-27 đến BR-31) code ở P06, vì thuộc luồng khắc phục. File này mô tả phần **dự báo** (P11) và cách các job chạy.

## 1. Nguyên tắc

- Dự báo chỉ để **tham khảo**: không tự động đổi điểm chính thức, không làm căn cứ kỷ luật.
- Luôn hiển thị kèm **khoảng tin cậy**, không bao giờ chỉ một con số.
- **Giai đoạn 1 (rule-based)** chạy từ kỳ thứ 2. **Giai đoạn 2 (học máy nhẹ)** chỉ bật khi một khu vực có ≥ 6 kỳ dữ liệu; trong bộ prompt này **chỉ làm giai đoạn 1** và để sẵn interface `Forecaster`.

## 2. Thuật toán giai đoạn 1 - `RuleBasedForecaster`

Đầu vào: chuỗi điểm chính thức `y_1..y_n` của khu vực (theo thứ tự kỳ), n ≥ 2.

1. **Xu hướng điểm tổng:** lấy tối đa 3 kỳ gần nhất, hồi quy tuyến tính bình phương tối thiểu theo chỉ số kỳ, ngoại suy 1 bước.
   - Ví dụ chuẩn (phải có unit test): 82, 78, 74 → dự báo **70,0**, xếp loại dự báo Đạt (xu hướng giảm 4 điểm mỗi kỳ, từ mức Tốt ở 2 kỳ đầu).
   - n = 2: dự báo = y_n + (y_n − y_{n−1}).
   - Kẹp kết quả trong [0, 100].
2. **Khoảng tin cậy:** `half_width = max(min_ci, k × s)`, với `s` là độ lệch chuẩn của toàn chuỗi (hoặc phần dư khi n ≥ 3), `k = 1.5`, `min_ci = 4` điểm (cả hai là tham số). Kẹp trong [0, 100].
3. **Dự báo theo từng chữ S:** áp dụng đúng thuật toán trên cho điểm từng nhóm S1..S5 (điểm nhóm tính bằng công thức BR-03 nhưng chỉ trên tiêu chí của nhóm đó). Nếu một nhóm tụt 2 kỳ liên tiếp thì sinh cảnh báo `score_drop` với ghi chú nhóm, **kể cả khi điểm tổng vẫn ≥ 75**.
4. **Lỗi lặp lại:** tiêu chí bị chấm ≤ 1 (theo ngưỡng `corrective_threshold`) ở 2 kỳ chính thức liên tiếp thì ghi vào `risk_criteria`, xếp đầu danh sách khắc phục của đơn vị, kèm ảnh kỳ trước.
5. **Mùa vụ học kỳ:** khi hiển thị, so sánh thêm với **cùng giai đoạn** (`semester_phase`) của học kỳ trước, bên cạnh so sánh với kỳ liền trước. Chỉ hiển thị, không đưa vào công thức ở giai đoạn 1.
6. **Xếp loại dự báo:** áp ngưỡng BR-04 lên `predicted_score`.
7. Lưu vào `forecasts` cùng `inputs_json` (chuỗi đầu vào, tham số) để truy vết.

## 3. Bảng điều khiển dự báo

- **Đơn vị** (4 khối): điểm và xếp loại dự báo kỳ tới; 3 tiêu chí rủi ro cao nhất (ảnh kỳ trước + gợi ý khắc phục lấy từ `proposed_action` gần nhất hoặc `evidence_note`); danh sách việc quá hạn và sắp hạn xếp theo hạn; vị trí so với đơn vị cùng `peer_group`.
- **Ban Điều phối:** bản đồ nhiệt toàn trường (xanh ≥ 75, vàng 60-74.99, đỏ < 60 hoặc có cảnh báo an toàn mở); top 10 tiêu chí lỗi lặp nhiều nhất toàn trường (làm căn cứ sửa tiêu chí, sửa đào tạo).

## 4. Lịch job (Vercel Cron, khai báo trong `vercel.json`, giờ UTC)

| Job (route) | Giờ Việt Nam | Biểu thức cron (UTC) | Việc làm |
|---|---|---|---|
| `/api/cron/alerts` | Hằng ngày 01:00 | `0 18 * * *` | Quét hạn tự đánh giá, khắc phục, thẻ đỏ, đào tạo; sinh/leo thang cảnh báo theo BR-27; idempotent qua `dedupe_key` |
| `/api/cron/forecast` | Hằng ngày 02:00 | `0 19 * * *` | Tính lại `forecasts`, `risk_criteria` cho chu kỳ đang mở |
| Handler `onCycleClosed` (không phải cron) | Ngay khi đóng kỳ | - | Sinh `score_drop` |
| `/api/cron/weekly-report` | Thứ Hai 07:00 | `0 0 * * 1` | Báo cáo tuần: việc quá hạn ≥ 7 ngày, cảnh báo đã leo thang, thẻ đỏ tồn đọng; gửi Ban Điều phối + Lãnh đạo |
| Handler `onAssessmentItemScored` (không phải cron) | Ngay khi lưu dòng chấm | - | Sinh `safety_fail` ngay trong ngày |

Mỗi job ghi `job_runs` (thời gian, số bản ghi, con trỏ nếu chưa xong) và xử lý theo lô để không vượt `maxDuration`. Có script chạy tay để test theo ngày giả lập: `pnpm tsx scripts/run-job.ts alerts --date=2027-03-10`.

> Gói Hobby của Vercel: cron tối đa 1 lần/ngày và có thể lệch giờ trong khung giờ đã đặt. Lịch trên đều là hằng ngày/hằng tuần nên chạy được; đừng thêm cron dày hơn khi chưa lên Pro.
