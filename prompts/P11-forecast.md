# P11 - Dự báo điểm và cảnh báo xu hướng (M11 phần còn lại) - P1

**Phụ thuộc:** P10 (tối thiểu P08). **Đọc kỹ:** docs/07 toàn bộ, BR-29.4.

## Prompt

```
Thực hiện giai đoạn P11 theo AGENTS.md và docs/07-forecast-alerts.md. Chỉ làm giai đoạn 1
(rule-based). Để sẵn interface Forecaster cho giai đoạn 2 nhưng KHÔNG cài học máy.
Dự báo luôn kèm khoảng tin cậy và nhãn "thông tin tham khảo". Trình bày kế hoạch trước.
```

## Việc cần làm

1. Schema + migration: `forecasts`, `risk_criteria`.
2. Interface `Forecaster` + `rule-based-forecaster.ts` đúng thuật toán docs/07 mục 2 (TypeScript thuần, unit test đầy đủ).
3. Route `/api/cron/forecast` (`0 19 * * *` UTC = 02:00 VN), xử lý theo lô: tính cho mọi khu vực có ≥ 2 kỳ chính thức; điểm tổng + từng nhóm S; tổng hợp lên đơn vị; ghi `inputs_json`.
4. Phát hiện lỗi lặp lại (tiêu chí ≤ ngưỡng ở 2 kỳ chính thức liên tiếp) vào `risk_criteria`; xếp đầu danh sách khắc phục.
5. Handler `onCycleClosed`: cảnh báo `score_drop` (tụt 2 kỳ liên tiếp hoặc tụt > 10 điểm; hoặc 1 nhóm S tụt 2 kỳ liên tiếp dù điểm tổng ≥ 75).
6. Điền khối dự báo vào dashboard đơn vị (4 khối docs/07 mục 3) và dashboard Ban Điều phối (bản đồ nhiệt, top lỗi lặp).
7. Hiển thị so sánh cùng giai đoạn học kỳ trước (`semester_phase`).

## Nghiệm thu

- [ ] Unit test: 82, 78, 74 → 70,0; n = 2; chuỗi phẳng; kẹp [0, 100]; CI tối thiểu `min_ci`.
- [ ] Test: S3 tụt 2 kỳ có cảnh báo dù tổng ≥ 75; khu vực chỉ có 1 kỳ thì không dự báo, hiện "Chưa đủ dữ liệu".
- [ ] Với dữ liệu demo 6 kỳ: dashboard hiển thị dự báo và bản đồ nhiệt.
