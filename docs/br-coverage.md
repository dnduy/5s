# Bao phủ quy tắc nghiệp vụ BR-01..BR-36

Bảng này nối mỗi quy tắc ở `docs/04-business-rules.md` với test kiểm nó (P12, docs/08 mục 4).
Tên file ở cột Test nằm trong `tests/unit/` hoặc `tests/integration/`. Cách tìm lại: `grep -rn "BR-xx" tests`.

Kết quả: **36/36 quy tắc có ít nhất 1 test.** Một số quy tắc có phần thuần giao diện, ghi ở cột Ghi chú;
phần đó được kiểm bằng Playwright (`e2e/uat-mobile.spec.ts`) hoặc chạy thử thủ công.

Luồng trọn chu kỳ (9 bước UAT, docs/08 mục 3) có thêm `tests/integration/end-to-end-cycle.test.ts`,
đi qua BR-05, BR-11, BR-17, BR-18, BR-19, BR-21, BR-22, BR-27, BR-29.5, BR-32, BR-33 trong một kịch bản.

| Quy tắc | Nội dung | Test | Ghi chú |
|---|---|---|---|
| BR-01 | Thang điểm từng tiêu chí | `self-assessment.test.ts`: Chấm và nộp (BR-01, BR-02, BR-06, BR-10, BR-11, BR-12)<br>`self-assessment.test.ts`: BR-01 không nhận điểm 0; BR-05 không bỏ được N/A tự động; điểm dự kiến (4, 2, N/A) = 75 |  |
| BR-02 | N/A (Không áp dụng) | `self-assessment.test.ts`: Chấm và nộp (BR-01, BR-02, BR-06, BR-10, BR-11, BR-12)<br>`criteria-infer.test.ts`: BR-02 điểm cũ 0 hoặc ô trống chuyển thành N/A, không có điểm 0<br>`score-calculator.test.ts`: BR-02 BR-03 loại tiêu chí N/A khỏi cả tử số và mẫu số: (4, 2, N/A) ra 75,00 |  |
| BR-03 | Công thức điểm phiếu (thang 100) | `self-assessment-rules.test.ts`: BR-03 chưa chấm thì chặn nộp, N/A thì không<br>`score-calculator.test.ts`: BR-03 phiếu toàn điểm 4 ra 100<br>`score-calculator.test.ts`: BR-02 BR-03 loại tiêu chí N/A khỏi cả tử số và mẫu số: (4, 2, N/A) ra 75,00 |  |
| BR-04 | Xếp loại | `score-calculator.test.ts`: BR-04 xếp loại đúng ở các biên<br>`score-calculator.test.ts`: BR-04 ngưỡng đọc từ tham số, đổi ngưỡng thì đổi xếp loại |  |
| BR-05 | Tiêu chí so với kỳ trước | `cycles.test.ts`: PreviousPeriodResolver trả false khi chưa có kỳ trước (BR-05)<br>`end-to-end-cycle.test.ts`: chạy đủ 9 bước từ tạo kỳ đến kỳ sau có dự báo<br>`self-assessment.test.ts`: Tạo phiếu tự đánh giá (BR-05, BR-07) |  |
| BR-06 | Điểm dự kiến hiển thị trực tiếp | `self-assessment.test.ts`: Chấm và nộp (BR-01, BR-02, BR-06, BR-10, BR-11, BR-12) | Phần hiển thị trực tiếp là UI (client component gọi cùng hàm `calculateScore`); test kiểm hàm tính và điểm dự kiến trả về khi lưu. Hiển thị trên màn hình kiểm ở e2e. |
| BR-07 | Bất biến phiên bản | `self-assessment.test.ts`: Tạo phiếu tự đánh giá (BR-05, BR-07)<br>`self-assessment.test.ts`: BR-07 phiếu lưu criteria_set_id và đủ dòng; BR-05 S53 tự N/A ở kỳ đầu<br>`self-assessment.test.ts`: Bất biến phiên bản (BR-07) |  |
| BR-08 | Tạo, sửa, nhân bản bộ tiêu chí ở trạng thái `draft`. Khi... | `cycles.test.ts`: Mở chu kỳ (P03, BR-08)<br>`criteria.test.ts`: BR-08 sửa tiêu chí của bộ locked bị chặn ở service<br>`criteria.test.ts`: BR-08 trigger Postgres chặn sửa tiêu chí và mở khóa bộ locked (bỏ qua service) |  |
| BR-09 | Mỗi checklist nên có 16-20 tiêu chí. Vượt 40 thì UI cảnh... | `criteria.test.ts`: BR-09 cảnh báo khi vượt 40 tiêu chí nhưng vẫn cho thêm<br>`criteria-infer.test.ts`: BR-09 cảnh báo khi vượt 40 tiêu chí, không cảnh báo ở 16-40 | Phần cảnh báo hiển thị là UI; test kiểm hàm và service trả cảnh báo. |
| BR-10 | Trạng thái phiếu tự đánh giá | `self-assessment.test.ts`: Chấm và nộp (BR-01, BR-02, BR-06, BR-10, BR-11, BR-12)<br>`self-assessment.test.ts`: BR-10 luồng đầy đủ: xác nhận, nộp khóa phiếu, trả lại, sửa, nộp lại, duyệt<br>`self-assessment-rules.test.ts`: BR-10 các bước chuyển hợp lệ |  |
| BR-11 | Dòng chấm có `score = 1` thì bắt buộc nhập `root_cause`... | `self-assessment.test.ts`: Chấm và nộp (BR-01, BR-02, BR-06, BR-10, BR-11, BR-12)<br>`self-assessment.test.ts`: BR-11 BR-12 chặn xác nhận và nộp khi thiếu ảnh hoặc nguyên nhân<br>`self-assessment-rules.test.ts`: BR-11 điểm 1 bắt buộc nguyên nhân, đề xuất và ảnh |  |
| BR-12 | Minh chứng | `self-assessment.test.ts`: Chấm và nộp (BR-01, BR-02, BR-06, BR-10, BR-11, BR-12)<br>`self-assessment.test.ts`: BR-11 BR-12 chặn xác nhận và nộp khi thiếu ảnh hoặc nguyên nhân<br>`self-assessment-rules.test.ts`: BR-12 điểm ≤ ngưỡng bắt buộc ảnh, theo tham số |  |
| BR-13 | Phiếu kiểm tra là phiếu riêng, | `inspections.test.ts`: Phiếu kiểm tra tách riêng (BR-13) |  |
| BR-14 | Đối chiếu chênh lệch | `inspections.test.ts`: Chênh lệch (BR-14) và ý kiến phản hồi (BR-15)<br>`inspections.test.ts`: BR-14 gắn cờ tiêu chí lệch ≥ large_gap_item; màn chênh lệch hiện khu vực lệch ≥ large_gap_total |  |
| BR-15 | Ý kiến phản hồi | `inspections.test.ts`: Chênh lệch (BR-14) và ý kiến phản hồi (BR-15)<br>`inspections.test.ts`: BR-15 quá hạn không gửi được ý kiến; đơn vị khác không gửi được |  |
| BR-16 | Kiểm tra chéo (P1) | `inspections.test.ts`: BR-16 kiểm tra chéo: không cho đơn vị tự chấm mình<br>`cross-check-pairing.test.ts`: Xếp cặp kiểm tra chéo (BR-16) |  |
| BR-17 | Điểm chính thức của kỳ | `cycle-close.test.ts`: Đóng kỳ (P08: BR-17, BR-32, BR-33)<br>`cycle-close.test.ts`: chọn điểm chính thức, xếp hạng trong nhóm, khóa phiếu và không đóng lại<br>`results-rules.test.ts`: BR-17 điểm chính thức |  |
| BR-18 | Tự sinh yêu cầu khắc phục | `corrective-alerts.test.ts`: BR-18 sinh việc khắc phục |  |
| BR-19 | Mức độ và hạn xử lý | `corrective-alerts.test.ts`: BR-19/BR-20 mức độ và hạn xử lý<br>`corrective-domain.test.ts`: BR-19 hạn xử lý |  |
| BR-20 | Trạng thái yêu cầu khắc phục | `corrective-alerts.test.ts`: BR-19/BR-20 mức độ và hạn xử lý<br>`corrective-domain.test.ts`: BR-20 trạng thái |  |
| BR-21 | Ai được đóng việc | `corrective-alerts.test.ts`: BR-21/BR-22/BR-23/BR-36 phúc tra và đóng việc |  |
| BR-22 | Yêu cầu làm lại phải nhập phần chưa đạt và hạn mới. | `corrective-alerts.test.ts`: BR-21/BR-22/BR-23/BR-36 phúc tra và đóng việc |  |
| BR-23 | Trong cùng một chu kỳ và cùng một khu vực, một tài khoản... | `corrective-alerts.test.ts`: BR-21/BR-22/BR-23/BR-36 phúc tra và đóng việc<br>`corrective-alerts.test.ts`: đơn vị cập nhật, gửi xác nhận cần ảnh sau; người trong đơn vị không đóng được; Ban Điều phối đóng với ngày thực tế<br>`corrective-alerts.test.ts`: người đã duyệt tự đánh giá khu vực kỳ này không đóng việc khắc phục (BR-23) |  |
| BR-24 | Kiểm tra viên phải hoàn thành khóa "Kiểm tra viên nội... | `training.test.ts`: BR-24: kiểm tra viên được giao chấm dựa trên khóa Kiểm tra viên nội bộ, hoàn thành thì đồng bộ auditor_certified_at<br>`inspections.test.ts`: Người chấm đủ điều kiện (BR-24, BR-23, docs/05 mục 3)<br>`inspections.test.ts`: BR-24 kiểm tra viên chưa có chứng nhận không được giao chấm |  |
| BR-25 | Trạng thái | `red-tags.test.ts`: Thẻ đỏ (P07, BR-25, BR-26)<br>`red-tag-rules.test.ts`: BR-25 trạng thái thẻ đỏ |  |
| BR-26 | Hạn xem xét thẻ đỏ là tham số `red_tag_review_days`. | `red-tags.test.ts`: Thẻ đỏ (P07, BR-25, BR-26)<br>`red-tags.test.ts`: BR-26: chưa chốt hạn thì không cảnh báo; đã chốt thì cảnh báo đúng ngày, không trùng, tự đóng khi xử lý<br>`red-tag-rules.test.ts`: BR-26 hạn xem xét |  |
| BR-27 | Ba mức cảnh báo | `corrective-alerts.test.ts`: BR-27..BR-30 cảnh báo<br>`corrective-domain.test.ts`: BR-27 leo thang theo ngày giả lập (hạn D = 20/12) |  |
| BR-28 | Người nhận phải bấm "Đã đọc". Cảnh báo chưa được xác... | `corrective-alerts.test.ts`: quét theo ngày mô phỏng: nhắc, cảnh báo, leo thang đúng người nhận; quét lại không trùng; đóng việc thì cảnh báo được xử lý | Nút "Đã đọc" là UI; test kiểm cảnh báo chưa xác nhận vẫn được leo thang. |
| BR-29 | Các loại cảnh báo bắt buộc | `training.test.ts`: BR-24: kiểm tra viên được giao chấm dựa trên khóa Kiểm tra viên nội bộ, hoàn thành thì đồng bộ auditor_certified_at<br>`corrective-alerts.test.ts`: BR-29.5 tiêu chí an toàn bị 1 điểm báo ngay; email đi theo cấu hình người nhận<br>`forecast.test.ts`: Cảnh báo tụt điểm (BR-29.4) |  |
| BR-30 | Job cảnh báo chạy hằng đêm (01:00), idempotent nhờ... | `corrective-alerts.test.ts`: BR-27..BR-30 cảnh báo |  |
| BR-31 | Kênh thông báo | `guides-notifications.test.ts`: Nhắc hạn nộp kế hoạch và email (P09, BR-31) |  |
| BR-32 | Chỉ xếp hạng trong cùng `peer_group` (xưởng so với... | `cycle-close.test.ts`: Đóng kỳ (P08: BR-17, BR-32, BR-33)<br>`cycle-close.test.ts`: chọn điểm chính thức, xếp hạng trong nhóm, khóa phiếu và không đóng lại<br>`results-rules.test.ts`: BR-32 xếp hạng theo nhóm |  |
| BR-33 | Đóng kỳ | `cycle-close.test.ts`: Đóng kỳ (P08: BR-17, BR-32, BR-33)<br>`cycle-close.test.ts`: chọn điểm chính thức, xếp hạng trong nhóm, khóa phiếu và không đóng lại<br>`self-assessment.test.ts`: BR-05 S53 không tự N/A ở kỳ thứ 2 khi kỳ trước có phiếu chính thức | Hộp xác nhận 2 bước (gõ mã kỳ) là UI; service bắt buộc mã kỳ. |
| BR-34 | Ghi audit cho: mọi chuyển trạng thái; mọi thay đổi điểm,... | `org.test.ts`: P01 audit vai trò, tham số, đơn vị (BR-34) |  |
| BR-35 | Không ai sửa hay xóa được `audit_logs`, kể cả Quản trị.... | `foundation.test.ts`: BR-35 audit_logs: DB từ chối UPDATE và DELETE | Màn hình tra cứu audit kiểm bằng chạy thử `next start` (P01). |
| BR-36 | Bắt buộc lưu đủ: ngày chấm, đơn vị, khu vực, loại khu... | `corrective-alerts.test.ts`: BR-21/BR-22/BR-23/BR-36 phúc tra và đóng việc |  |

## Bổ sung ở P12

| Hạng mục | Test |
|---|---|
| Khóa tài khoản sau `login_max_failed` lần sai, ghi audit, mở khóa đặt lại bộ đếm | `login-guard.test.ts` |
| 9 bước UAT ở tầng service | `end-to-end-cycle.test.ts` |
| Bước 3 đến 6 ở 375px, không tràn ngang các trang chính theo vai trò | `e2e/uat-mobile.spec.ts` (chạy trên máy có trình duyệt) |
