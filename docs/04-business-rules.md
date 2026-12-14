# 04. Quy tắc nghiệp vụ (NGUỒN CHUẨN)

> File này có độ ưu tiên cao nhất. Mỗi quy tắc có mã `BR-xx`; test phải ghi mã quy tắc trong tên test, ví dụ `it('BR-03 loại tiêu chí N/A khỏi cả tử số và mẫu số')`.

## 1. Tính điểm

**BR-01. Thang điểm từng tiêu chí:** 4 = Xuất sắc, 3 = Tốt, 2 = Đạt, 1 = Chưa đạt. **Không có giá trị 0.**

**BR-02. N/A (Không áp dụng)** là trạng thái riêng (`is_not_applicable = true`, `score = null`). UI không cho nhập 0. Import dữ liệu cũ: ô trống hoặc 0 trong cột "không áp dụng" đều chuyển thành N/A.

**BR-03. Công thức điểm phiếu (thang 100):**
```
A = tập tiêu chí đã chấm và không N/A
score = Σ_{i∈A}(score_i × weight_i) / Σ_{i∈A}(max_score_i × weight_i) × 100
```
- Làm tròn 2 chữ số khi lưu.
- Nếu `A` rỗng thì `score = null`, phiếu không nộp được.
- Phiếu chỉ nộp được khi mọi tiêu chí đã được chấm hoặc đánh N/A.

**BR-04. Xếp loại** (ngưỡng là tham số trong `settings`, mặc định):
| Điểm | Xếp loại | Enum |
|---|---|---|
| ≥ 90 | Xuất sắc | `excellent` |
| ≥ 75 | Tốt | `good` |
| ≥ 60 | Đạt | `pass` |
| < 60 | Cần cải thiện | `needs_improvement` → đơn vị phải nộp kế hoạch khắc phục trong 14 ngày |

**BR-05. Tiêu chí so với kỳ trước** (`compares_previous = true`, thường là S53): nếu khu vực chưa có phiếu chính thức ở kỳ trước thì hệ thống tự đặt N/A (`na_auto = true`) khi tạo phiếu. Người chấm không bỏ được N/A tự động này.

**BR-06. Điểm dự kiến hiển thị trực tiếp** khi đang chấm (client component), import đúng hàm `calculateScore` từ `score-calculator.ts`.

**BR-07. Bất biến phiên bản:** phiếu lưu `criteria_set_id`; đổi bộ tiêu chí kỳ sau không làm đổi điểm kỳ cũ. Tính lại điểm kỳ cũ luôn phải ra đúng con số đã lưu (có test hồi quy).

## 2. Bộ tiêu chí

**BR-08.** Tạo, sửa, nhân bản bộ tiêu chí ở trạng thái `draft`. Khi chu kỳ dùng bộ đó chuyển sang `open`, bộ tiêu chí bị `locked`; muốn sửa phải nhân bản ra phiên bản mới cho kỳ sau.

**BR-09.** Mỗi checklist nên có 16-20 tiêu chí. Vượt 40 thì UI cảnh báo, không chặn.

## 3. Tự đánh giá và kiểm tra

**BR-10. Trạng thái phiếu tự đánh giá:**
```
draft → submitted (đầu mối bấm nộp, sau khi Trưởng đơn vị xác nhận)
submitted → pending_review (tự động ngay khi nộp, khóa sửa)
pending_review → approved | returned
returned → draft (mở lại cho đơn vị sửa đến return_deadline) → submitted ...
```
Phiếu ở `submitted` / `pending_review` / `approved` thì đơn vị không sửa được.

**BR-11.** Dòng chấm có `score = 1` thì bắt buộc nhập `root_cause` và `proposed_action`, cùng ít nhất 1 ảnh.

**BR-12. Minh chứng:** mọi dòng có `score ≤ 2` phải có ít nhất 1 ảnh (mặc định; ngưỡng là tham số `evidence_required_max_score`).

**BR-13. Phiếu kiểm tra là phiếu riêng,** do Ban Điều phối hoặc kiểm tra viên chấm độc lập; **không được sửa phiếu tự đánh giá của đơn vị.**
Trạng thái phiếu kiểm tra: `not_started → in_progress → published → has_feedback`.

**BR-14. Đối chiếu chênh lệch:** với từng tiêu chí, nếu `|self.score - inspection.score| ≥ 2` thì gắn `large_gap_flag` lên dòng của phiếu kiểm tra. Bảng điều khiển hiển thị đơn vị có độ chênh điểm tổng (tự đánh giá − kiểm tra) ≥ 10 điểm (tham số).

**BR-15. Ý kiến phản hồi:** đơn vị gửi trong `feedback_window_days` sau khi công bố; chỉ lưu kèm phiếu, không làm đổi điểm.

**BR-16. Kiểm tra chéo (P1):** hệ thống tự xếp cặp đơn vị chấm - đơn vị được chấm theo cùng `peer_group` nếu có thể; loại cặp tự chấm mình; loại người đang phụ trách khu vực của đơn vị được chấm; tránh lặp cặp của kỳ ngay trước. Người tạo lịch không được tự xếp mình chấm đơn vị có quan hệ phụ trách trực tiếp.

**BR-17. Điểm chính thức của kỳ** cho mỗi khu vực, mặc định:
1. Có phiếu kiểm tra `published` (`periodic` hoặc `cross`) thì lấy phiếu mới nhất;
2. Nếu không có, lấy phiếu tự đánh giá `approved`;
3. Phiếu `surprise` không thay điểm chính thức, chỉ sinh khắc phục và đưa vào thống kê.

Cách chọn này là tham số `official_score_source` (xem `10-open-decisions.md` D1). Khi đóng kỳ, gắn `is_official = true` cho phiếu được chọn.

## 4. Khắc phục

**BR-18. Tự sinh yêu cầu khắc phục** cho mọi dòng có `score = 1` (mặc định; ngưỡng là tham số `corrective_threshold`), ở cả phiếu tự đánh giá khi được duyệt lẫn phiếu kiểm tra khi công bố. Mỗi cặp (khu vực, tiêu chí, kỳ) có tối đa 1 yêu cầu đang mở; phát sinh lần 2 thì cập nhật yêu cầu cũ và ghi update.

**BR-19. Mức độ và hạn xử lý:**
| Severity | Ví dụ | Hạn |
|---|---|---|
| `safety` | Lối thoát hiểm bị chặn, bình chữa cháy bị che, thiếu bảo hộ ở xưởng/PTN, hóa chất để sai vị trí | 3 ngày + cảnh báo **ngay trong ngày phát hiện** |
| `housekeeping` | Dụng cụ chưa có vị trí cố định, sàn còn dầu mỡ, hồ sơ chưa phân loại | 7 ngày |
| `procurement` | Thiếu shadow board, hỏng giá kệ, hỏng đèn, cần thay biển | Ban Điều phối duyệt hạn riêng; trước khi duyệt thì `due_on = null` và hiện trong danh sách "Chờ duyệt hạn" |

Severity mặc định lấy từ `criteria.default_severity`; người chấm đổi được khi chấm, việc đổi được ghi audit. Số ngày hạn là tham số trong `settings`.

**BR-20. Trạng thái yêu cầu khắc phục:**
```
new → in_progress → pending_verification → closed
                                 ↘ rework → in_progress (return_count++)
bất kỳ trạng thái mở nào + quá due_on → overdue (cờ; khi gửi xác nhận thì về pending_verification)
```

**BR-21. Ai được đóng việc:** chỉ Ban Điều phối hoặc kiểm tra viên được giao. **Người thuộc đơn vị thực hiện không bao giờ được đóng** (kể cả khi người đó kiêm vai trò khác). Đóng việc bắt buộc: có ảnh `after`, nhập `actual_completed_on`, chọn Đạt.

**BR-22.** Yêu cầu làm lại phải nhập phần chưa đạt và hạn mới.

## 5. Tách quyền (Segregation of Duties)

**BR-23.** Trong cùng một chu kỳ và cùng một khu vực, một tài khoản không được giữ quá 1 trong 3 quyền: **chấm (phiếu kiểm tra)**, **duyệt (phiếu tự đánh giá)**, **đóng việc khắc phục**. Kiểm tra ở `authorize()` và ở service (2 lớp), có test.

**BR-24.** Kiểm tra viên phải hoàn thành khóa "Kiểm tra viên nội bộ" mới được giao lịch chấm. Trước khi có module đào tạo (P10), dùng cờ `users.auditor_certified_at`.

## 6. Thẻ đỏ

**BR-25. Trạng thái:** `tagged → pending_decision → keep | relocate | disposed`; quá hạn xem xét thì thêm cờ `overdue_backlog`.

**BR-26.** Hạn xem xét thẻ đỏ là tham số `red_tag_review_days`. **Tài liệu gốc đang mâu thuẫn (3-5 ngày và 2 tuần)**, nên Ban Điều phối phải chốt. Khi chưa chốt (giá trị null), hệ thống không phát cảnh báo tồn đọng và hiện banner nhắc Quản trị cấu hình.

## 7. Cảnh báo

**BR-27. Ba mức cảnh báo:**
| Mức | Khi nào | Người nhận | Hành động |
|---|---|---|---|
| `remind` | Trước hạn 3 ngày | Đầu mối 5S của đơn vị | Thông báo in-app, thêm vào "Sắp đến hạn" |
| `warning` | Đến hạn mà chưa xong | Đầu mối 5S (Đội trưởng 5S) của đơn vị và người phụ trách khu vực; xem D6 | Đánh dấu quá hạn, nổi bật trên dashboard |
| `escalated` | Quá hạn 3 ngày; quá hạn 7 ngày | 3 ngày: Trưởng đơn vị + Ban Điều phối; 7 ngày: thêm vào báo cáo tuần của trường | Leo thang, ghi vào hồ sơ kỳ của đơn vị |

**BR-28.** Người nhận phải bấm "Đã đọc". Cảnh báo chưa được xác nhận vẫn tính là chưa xử lý khi leo thang và khi tổng hợp.

**BR-29. Các loại cảnh báo bắt buộc** (`AlertType`):
1. `late_self_assessment`: chưa nộp tự đánh giá đúng hạn.
2. `overdue_corrective`: yêu cầu khắc phục quá hạn (phân theo severity).
3. `red_tag_backlog`: thẻ đỏ tồn đọng quá mốc.
4. `score_drop`: điểm tụt 2 kỳ liên tiếp hoặc tụt > 10 điểm trong 1 kỳ.
5. `safety_fail`: tiêu chí an toàn bị chấm 1, cảnh báo **ngay khi lưu dòng chấm** (handler `onAssessmentItemScored`), không đợi cron.
6. `untrained_scorer`: người chưa hoàn thành khóa 5S cơ bản nhưng đã được giao quyền chấm.

**BR-30.** Job cảnh báo chạy hằng đêm (01:00), idempotent nhờ `dedupe_key`. Riêng `safety_fail` phát realtime.

**BR-31. Kênh thông báo:** in-app (database) là kênh chính thức; email là kênh bổ trợ; Zalo làm qua interface `ZaloNotifier`, mặc định tắt (`NullZaloNotifier`).

## 8. Xếp hạng, tổng kết

**BR-32.** Chỉ xếp hạng trong cùng `peer_group` (xưởng so với xưởng, không so xưởng với văn phòng). Điểm đơn vị trong một nhóm = trung bình điểm chính thức của các khu vực thuộc nhóm đó.

**BR-33. Đóng kỳ:** khóa toàn bộ phiếu; chốt `is_official`; tính xếp hạng; tạo báo cáo tổng kết (điểm, xếp loại, điểm mạnh, điểm cần cải thiện, số khắc phục quá hạn, số thẻ đỏ tồn đọng); lập danh sách đơn vị `needs_improvement`. Đóng kỳ là thao tác không đảo ngược, phải có hộp xác nhận 2 bước và ghi audit.

## 9. Kiểm toán

**BR-34.** Ghi audit cho: mọi chuyển trạng thái; mọi thay đổi điểm, severity, hạn; đổi phân quyền; đổi `settings`; đổi người phụ trách khu vực; khóa bộ tiêu chí; đóng kỳ. Lưu `before` / `after` dạng JSON.

**BR-35.** Không ai sửa hay xóa được `audit_logs`, kể cả Quản trị. Có màn hình tra cứu audit (lọc theo đối tượng, người, ngày) cho Quản trị và Ban Điều phối.

## 10. Dữ liệu tối thiểu cho dự báo

**BR-36.** Bắt buộc lưu đủ: ngày chấm, đơn vị, khu vực, loại khu vực, mã tiêu chí, điểm, ảnh, người chấm, trạng thái khắc phục, `actual_completed_on`. Thiếu `actual_completed_on` thì không đóng được việc (đã chặn ở BR-21).
