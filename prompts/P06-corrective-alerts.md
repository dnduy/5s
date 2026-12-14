# P06 - Khắc phục, phúc tra và cảnh báo lõi (M7 + phần cảnh báo P0 của M11)

**Phụ thuộc:** P05. **Đọc kỹ:** BR-18 đến BR-23, BR-27 đến BR-31, BR-36, docs/07 mục 4.
> Giai đoạn lớn; có thể chia **P06a** (khắc phục + phúc tra) và **P06b** (alert engine + cron + thông báo).

## Prompt

```
Thực hiện giai đoạn P06 theo AGENTS.md. Đơn vị KHÔNG bao giờ được tự đóng việc khắc phục
(BR-21). Đóng việc bắt buộc có ảnh sau + actual_completed_on. Cảnh báo an toàn phát ngay khi
lưu dòng chấm (BR-29.5). Cron cảnh báo phải idempotent (BR-30) và xử lý theo lô (docs/02 mục 6). Trình bày kế hoạch trước.
```

## P06a - Khắc phục và phúc tra

1. Schema + migration: `corrective_actions`, `corrective_action_updates`, `corrective_action_media`. pgEnum: `corrective_status`.
2. `generateCorrectiveActions` (handler của sự kiện `SelfAssessmentApproved` và `InspectionPublished`, chạy trong cùng transaction); sinh yêu cầu cho dòng ≤ `corrective_threshold` (BR-18); chống trùng theo (area, criterion, cycle); gán người chịu trách nhiệm qua `responsibleOn()`.
3. `src/server/domain/corrective/deadline-resolver.ts` (hàm thuần) theo BR-19: safety +3 ngày, housekeeping +7 ngày (từ settings), procurement = null và vào hàng đợi "Chờ duyệt hạn" (coordinator duyệt, ghi audit).
4. Service + action: `updateProgress`, `submitForVerification` (bắt buộc ≥ 1 ảnh after), `verifyAndClose` (BR-21: kiểm tra người đóng không thuộc đơn vị thực hiện + `assertDutySegregation`; bắt buộc `actual_completed_on`), `requestRework` (BR-22: nội dung + hạn mới, `return_count++`).
5. Màn hình: danh sách khắc phục (bộ lọc docs/06 mục 4); chi tiết có timeline updates; màn hình phúc tra so sánh ảnh trước/sau; màn hình mobile cho đơn vị cập nhật và chụp ảnh sau.

## P06b - Cảnh báo lõi

1. Schema + migration: `alerts`, `alert_recipients`, `notifications`, `notification_preferences`. pgEnum: `alert_type`, `alert_level`, `alert_status`.
2. `src/server/domain/alerts/escalation-rules.ts` (hàm thuần: cho ngày hiện tại và hạn, trả mức cảnh báo + người nhận) + service `runAlertSweep(date)` theo BR-27, BR-28 cho các loại: `late_self_assessment`, `overdue_corrective`, `safety_fail`, `untrained_scorer` (dựa trên `auditor_certified_at` trước khi có P10). Loại `red_tag_backlog` làm ở P07; `score_drop` làm ở P11.
3. Handler `onAssessmentItemScored`: tiêu chí severity safety bị chấm 1 thì phát alert ngay, gửi Đầu mối + Trưởng đơn vị + Ban Điều phối.
4. Route `/api/cron/alerts` (Vercel Cron `0 18 * * *` UTC = 01:00 VN) gọi `runAlertSweep(today)`, xử lý theo lô, ghi `job_runs`; script `pnpm tsx scripts/run-job.ts alerts --date=` để test theo ngày giả lập; `dedupe_key` = `type:subject:level:date`.
5. Trung tâm cảnh báo: danh sách theo mức; nút "Đã đọc" (BR-28); huy hiệu số cảnh báo chưa đọc trên header.
6. Thông báo: `notify(userIds, payload)` ghi bảng `notifications` (kênh chính thức) + gửi email qua Resend nếu người dùng bật; interface `ZaloNotifier` + `NullZaloNotifier` (BR-31). Gửi email sau khi transaction commit, lỗi email không làm rollback nghiệp vụ.
7. Route `/api/cron/weekly-report` (`0 0 * * 1` UTC = thứ Hai 07:00 VN): việc quá hạn ≥ 7 ngày, cảnh báo đã leo thang; gửi coordinator + leadership.

## Nghiệm thu

- [ ] Test BR-18, BR-19, BR-20, BR-21 (kể cả khi người đơn vị có role auditor), BR-22, BR-27, BR-28, BR-29.5, BR-30 (chạy sweep 2 lần cùng ngày không sinh trùng), BR-36.
- [ ] Test leo thang theo ngày giả lập: hạn D → D-3 remind, D warning, D+3 escalated (Trưởng đơn vị + Ban Điều phối), D+7 vào báo cáo tuần.
- [ ] Kịch bản UAT bước 3-6 (docs/08 mục 3) chạy được trên giao diện.
