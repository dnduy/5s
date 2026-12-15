# PROGRESS - HueIC 5S Digital

> Agent cập nhật file này **cuối mỗi giai đoạn**. Chủ dự án đọc file này để biết tình trạng mà không cần đọc code.

## Tổng quan

| Giai đoạn | Nội dung | Trạng thái | Ngày xong | Review R1 |
|---|---|---|---|---|
| P00 | Khởi tạo, nền móng | ⚠ Hoàn thành có tồn | 2026-12-14 | Tự rà theo R1 |
| P01 | Người dùng, đơn vị, khu vực | ☑ Hoàn thành | 2026-12-14 | Tự rà theo R1 |
| P02 | Bộ tiêu chí, import | ☑ Hoàn thành | 2026-12-14 | Tự rà theo R1 |
| P03 | Chu kỳ, kế hoạch | ☑ Hoàn thành | 2026-12-14 | Tự rà theo R1 |
| P04 | Engine điểm, tự đánh giá | ☑ Hoàn thành | 2026-12-14 | Tự rà theo R1 |
| P05 | Kiểm tra, kiểm tra chéo | ☑ Hoàn thành | 2026-12-14 | Tự rà theo R1 |
| P06 | Khắc phục, phúc tra, cảnh báo lõi | ☑ Hoàn thành | 2026-12-14 | Tự rà theo R1 |
| P07 | Thẻ đỏ | ☑ Hoàn thành | 2026-12-14 | Tự rà theo R1 |
| P08 | Dashboard, đóng kỳ, báo cáo | ☑ Hoàn thành | 2026-12-14 | Tự rà theo R1 |
| P09 | Hướng dẫn, thông báo | ☑ Hoàn thành | 2026-12-14 | Tự rà theo R1 |
| P10 | Đào tạo nội bộ | ☑ Hoàn thành | 2026-12-14 | Tự rà theo R1 |
| P11 | Dự báo | ☑ Hoàn thành | 2026-12-14 | Tự rà theo R1 |
| P12 | Hoàn thiện, triển khai | ☑ Hoàn thành | 2026-12-14 | Tự rà theo R1 |
| P13 | Nạp checklist thật, danh sách phòng | ⚠ Hoàn thành có tồn | 2026-12-15 | Tự rà theo R1 |

Trạng thái dùng: ☐ Chưa làm / ◐ Đang làm / ☑ Hoàn thành / ⚠ Hoàn thành có tồn.

---

## Nhật ký giai đoạn (thêm mới lên trên)

### P13 - Nạp checklist thật và danh sách phòng - 2026-12-15
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/5s-import-checklist-that`)
**Đã làm:**
- Importer đọc được định dạng checklist của trường: tên sheet có emoji, cột `STT` chứa mã, `Tiêu chí đánh giá (…)`, `Trọng số (%)`, sheet thí điểm không có trọng số; bỏ sheet Tổng hợp, Kiểm tra nhanh, Nhật ký; bỏ dòng tiêu đề nhóm và dòng chữ ký cuối sheet mà không cảnh báo thừa.
- Chạy trên DB local: file checklist chính ra 4 bộ 16/16/20/16 (khớp kỳ vọng), file thí điểm ra 2 bộ 16/20 (trọng số 1). Gợi ý An toàn: Phòng học S23, Xưởng S24, S33, S43, S53.
- Thêm import danh sách phòng (`scripts/import-rooms.ts`, `src/server/services/rooms-import.ts`) với file gán phòng → đơn vị, loại khu vực; không đọc cột người phụ trách, số điện thoại.
- `data/import/` vào `.gitignore`: file thật của trường không lên repo công khai.
- Nạp đủ 21 phòng vào DB local: 10 phòng gán chắc, 11 phòng gán tạm theo lời chủ dự án (ghi chú "Gán tạm, quản trị cập nhật đơn vị và loại khu vực sau"). Màn hình sửa khu vực thêm ô **Đơn vị quản lý** để quản trị đổi đơn vị sau, có audit.
**File chính:** `src/config/criteria-import.ts`, `src/server/services/{criteria-import,rooms-import}.ts`, `scripts/import-rooms.ts`, `docs/user-guide/import-tieu-chi.md`.
**Migration mới:** không.
**Test:** 175 pass / 0 fail (thêm 1 test đổi đơn vị khu vực, 4 test unit với fixture giả theo bố cục file thật). `lint`, `typecheck`, `build`: qua.
**Còn tồn:** 11 phòng gán tạm (phòng lãnh đạo, phòng họp, hội trường, phòng nghỉ vào P-HC; phòng QTĐT, xưởng xây dựng, nội thất, bếp vào P-QTDT; quản trị mạng vào K-CNTT), quản trị website sửa sau. Mẫu kế hoạch 5S khoa (Word) chi tiết hơn bảng `unit_plans` hiện có, chưa làm.
**Cần chủ dự án quyết:** bộ checklist nào là chính thức; có làm form kế hoạch khoa theo mẫu Word không; đổi "Khoa Nhiệt" thành "Khoa Nhiệt lạnh" không.

### P12 - Hoàn thiện, bảo mật, kiểm thử trọn chu kỳ, tài liệu triển khai - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Test tích hợp trọn chu kỳ 9 bước UAT ở tầng service (`tests/integration/end-to-end-cycle.test.ts`).
- Playwright: `playwright.config.ts` (máy 375px, iPhone 13) và `e2e/uat-mobile.spec.ts` (chấm 1 điểm tiêu chí an toàn có ảnh, khắc phục, duyệt, phúc tra làm lại rồi đóng, không cuộn ngang ở 5 vai trò).
- `docs/br-coverage.md` (BR-01 đến BR-36 ánh xạ sang test, 36/36), `docs/uat-checklist.md`.
- Header bảo mật trong `next.config.ts` (CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, HSTS ở Production).
- Khóa tài khoản sau `login_max_failed` lần sai liên tiếp (setting mới, mặc định 5, 0 là không khóa); ghi audit `lock`; Quản trị mở lại thì đếm về 0.
- Index cho các truy vấn dashboard, danh sách khắc phục, cảnh báo (migration `0018`); `vercel.json` chọn vùng `sin1`.
- Script `pnpm backup:blob` tải ảnh trên Vercel Blob về máy.
- `docs/deploy.md` (Neon, Vercel, biến môi trường, migrate trước khi promote, cron, giới hạn gói, sao lưu, checklist go-live) và hướng dẫn sử dụng 7 vai trò trong `docs/user-guide/`.
**File chính:** `src/server/services/login-guard.ts`, `src/server/auth/index.ts`, `next.config.ts`, `src/server/db/schema/*`, `e2e/*`, `scripts/backup-blob.ts`, `docs/deploy.md`, `docs/user-guide/*`.
**Migration mới:** `0018_p12_indexes.sql`.
**Test:** 170 pass / 0 fail (28 file); `pnpm lint`, `pnpm typecheck`, `pnpm build`: qua. Chạy thử bằng `next start`: đủ header bảo mật; sai mật khẩu 5 lần thì tài khoản bị khóa, mật khẩu đúng sau đó bị từ chối, có dòng audit `lock`; lỗi 403 sai origin và 429 không bị đếm.
**Quyết định kỹ thuật đã đưa ra:** khóa nghĩa là `is_active=false`, Quản trị mở lại; chỉ đếm lần đăng nhập sai mật khẩu (lỗi UNAUTHORIZED); cache dashboard để sau vì dữ liệu nhỏ và cần số liệu tức thời sau khi chấm.
**Còn tồn (chưa làm được, lý do):**
- Chưa chạy Playwright e2e: môi trường này không tải trình duyệt; chạy trên máy chủ dự án theo `docs/uat-checklist.md`. Các mục "kiểm tra 375px" còn tồn ở các giai đoạn trước nay nằm trong spec này.
- Chưa có ảnh chụp màn hình trong hướng dẫn sử dụng, logo PWA thật, số đo cold start (bảng chừa trống trong `docs/deploy.md`).
- Chưa deploy Vercel/Neon theo dặn của chủ dự án.
**Cần chủ dự án quyết (đã ghi D-xx trong docs/10):**
- Giới hạn đăng nhập 5 lần/phút tính theo IP: nếu cả trường dùng chung IP thì nên nâng (xem `docs/deploy.md` mục 6).
- Các mục D2, D9, D10, D11 và tham số dự báo đã nêu ở các giai đoạn trước.

### P11 - Dự báo, lỗi lặp, cảnh báo tụt điểm - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Bảng `forecasts` (khu vực và đơn vị, theo tổng và từng chữ S, kèm khoảng tin cậy, đầu vào lưu `inputs_json`) và `risk_criteria`.
- `Forecaster` và `RuleBasedForecaster` (`rule_v1`): hồi quy tối đa 3 kỳ, khoảng tin cậy max(min_ci, k × độ lệch), cắt trong 0..100; tham số đọc từ cài đặt `forecast`.
- Đóng kỳ (sự kiện `CycleClosed`): cảnh báo `score_drop` theo khu vực (tổng giảm 2 kỳ liên tiếp hoặc giảm mạnh hơn `score_drop_points`; nhóm S giảm 2 kỳ liên tiếp kể cả khi tổng ≥ 75), ghi `risk_criteria`, tính lại dự báo. Job `forecast` (02:00) tính lại, chạy nhiều lần không nhân bản.
- Màn hình **Dự báo** theo bản demo (thẻ khu vực có mức nguy cơ, biểu đồ dự báo có dải tin cậy, dự báo từng chữ S, tiêu chí lỗi lặp). Trang chủ đơn vị: dự báo kỳ tới kèm khoảng, cột dự báo từng khu vực, 3 tiêu chí nguy cơ lỗi lặp kèm ảnh và gợi ý, so sánh kỳ trước và cùng giai đoạn học kỳ trước. Trang chủ toàn trường: cột dự báo trong xếp hạng, cột "Kỳ tới*" trên bản đồ nhiệt (đỏ khi còn việc an toàn mở), top 10 lỗi lặp.
- Danh sách khắc phục xếp lỗi lặp lên đầu, nhãn "Lỗi lặp".
- Dữ liệu mẫu: xưởng Khoa Nhiệt bị chấm 1 ở S22, S33 trong 3 kỳ lịch sử gần nhất để có lỗi lặp chạy thử.
- Hướng dẫn: `docs/user-guide/du-bao.md`.
**File chính:** `src/server/domain/forecast/*`, `src/server/services/forecast.ts`, `src/server/db/schema/forecast.ts`, `src/app/(app)/forecast/page.tsx`, `src/components/dashboard/*`, `src/server/services/corrective.ts`.
**Migration mới:** `0017_forecast.sql`.
**Test:** 167 pass / 0 fail. Mới: 12 test thuật toán (82, 78, 74 dự báo 70, khoảng 66 đến 74; 2 kỳ; dưới 2 kỳ; dữ liệu phẳng; cửa sổ; cắt biên; nhiễu); tích hợp: S3 tụt 2 kỳ có cảnh báo dù tổng ≥ 75 và không trùng khi chạy lại, khu vực 1 kỳ chưa có dự báo, phạm vi xem (đơn vị chỉ thấy mình, kiểm tra viên 403), dữ liệu mẫu 6 kỳ có dự báo và job idempotent. `pnpm db:reset`, `lint`, `typecheck`, `build`: qua. Chạy `next start`: Ban Điều phối, trưởng đơn vị, thành viên mở được Dự báo; kiểm tra viên 403.
**Quyết định kỹ thuật đã đưa ra:**
- Cảnh báo tụt điểm sinh ở cấp khu vực (điểm chính thức tính theo khu vực), không sinh thêm ở cấp đơn vị để tránh trùng.
- `forecasts` thêm cột `peer_group` để dự báo đơn vị theo từng nhóm so sánh như bảng xếp hạng; `cycle_id` (kỳ đích) để trống khi chưa có kỳ đang mở.
- `risk_criteria` gắn với kỳ đã đóng gần nhất (dữ liệu chính thức), không phải kỳ đang mở như bảng job trong docs/07; việc khắc phục ở kỳ đang mở được coi là lỗi lặp nếu khớp kỳ đã đóng ngay trước.
- Lỗi lặp xếp đầu danh sách khắc phục, đứng trước cả việc an toàn, theo đúng docs/07 mục 4.
- Phase 2 (mô hình học máy khi đủ `ml_min_periods` kỳ) chưa làm; `forecasterFor` luôn trả bản quy tắc.
**Còn tồn:** Kiểm tra giao diện 375px bằng trình duyệt tự động làm ở P12.
**Cần chủ dự án quyết:** tham số `forecast` và `score_drop_points` thực tế (hiện để mặc định theo docs/07).

### P10 - Đào tạo nội bộ - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Bảng `courses`, `course_materials`, `quizzes`, `quiz_questions`, `quiz_options`, `enrollments` (một người một lượt mỗi khóa; ràng buộc hoàn thành phải có thời điểm hoàn thành; điểm 0 đến 100). Thêm loại cảnh báo `training_overdue`.
- Service: danh sách khóa và khóa của tôi, chi tiết (đáp án đúng chỉ hiện cho Ban Điều phối), tạo và sửa khóa, tài liệu (ảnh qua kho minh chứng, đường dẫn chỉ nhận https), câu hỏi trắc nghiệm (2 đến 8 đáp án, đúng 1 đáp án đúng), giao khóa theo vai trò và đơn vị (không trùng, không reset kết quả, gửi thông báo), làm bài và chấm, đánh dấu quá hạn, báo cáo theo phạm vi `reports.export`.
- BR-24: kiểm tra viên phải hoàn thành các khóa bắt buộc đang bật mới được giao chấm; `auditor_certified_at` được đồng bộ từ kết quả khóa. BR-29.6: job `alerts` báo người chấm chưa qua khóa 5S cơ bản hoặc Kiểm tra viên nội bộ; báo khóa quá hạn cho người học, trưởng đơn vị, đầu mối, leo thang lên Ban Điều phối.
- Màn hình: **Đào tạo** (khóa của tôi, tất cả khóa, % hoàn thành cho người quản lý), chi tiết khóa (tài liệu, bài kiểm tra ô chọn lớn cho điện thoại, khu quản lý: giao khóa, thêm tài liệu, câu hỏi), thêm và sửa khóa, **Báo cáo đào tạo**. Menu thêm mục Đào tạo cho mọi vai trò.
- Seed cấu hình: 4 khóa khung "Chờ biên soạn". Dữ liệu mẫu: câu hỏi [DỮ LIỆU MẪU] và kết quả học để chạy thử cảnh báo.
- Hướng dẫn: `docs/user-guide/dao-tao.md`.
**File chính:** `src/server/db/schema/training.ts`, `src/server/services/training.ts`, `src/server/actions/training.ts`, `src/server/seed/training.ts`, `src/server/jobs/alert-sweep.ts`, `src/components/training/*`, `src/app/(app)/training/**`.
**Migration mới:** `0016_training.sql`.
**Test:** 151 pass / 0 fail. Mới: seed khung idempotent; quản lý khóa và kiểm tra câu hỏi, người học không thấy đáp án; giao theo vai trò và đơn vị (không trùng, có thông báo, không reset khóa đã xong); làm bài đạt và chưa đạt; BR-24 và BR-29.6 (kiểm tra viên chưa qua khóa bị chặn, qua bài thì được giao, cảnh báo người chấm chưa đào tạo); quá hạn sinh cảnh báo, phạm vi báo cáo, hoàn thành thì đóng cảnh báo. Test cũ chuyển sang chứng nhận qua khóa (`certifyScorer`). `pnpm db:reset`, `lint`, `typecheck`, `build`: qua. Chạy `next start`: thành viên học được, bị 403 ở báo cáo và thêm, sửa khóa; trưởng đơn vị xem được báo cáo; Ban Điều phối mở được tất cả.
**Quyết định kỹ thuật đã đưa ra:**
- Chứng nhận chấm điểm = hoàn thành mọi khóa đang bật có cờ "bắt buộc để chấm"; nếu không có khóa nào như vậy thì dùng lại cờ `auditor_certified_at` như trước.
- Thiếu khóa 5S cơ bản trong hệ thống thì coi như mọi người đã qua (không sinh cảnh báo giả).
- Bài kiểm tra chỉ trắc nghiệm một đáp án, làm lại không giới hạn số lần.
**Còn tồn:** Kiểm tra giao diện bài kiểm tra ở 375px bằng trình duyệt tự động làm ở P12.
**Cần chủ dự án quyết:** nội dung, câu hỏi thật và điểm chuẩn của 4 khóa (hiện chỉ là khung và câu hỏi mẫu).

### P09 - Hướng dẫn, thư viện mẫu, thông báo - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Bảng `guides` (loại quy định, hướng dẫn, ảnh mẫu, video, hỏi đáp; nội dung markdown; ảnh qua `media`; đường dẫn chỉ nhận https; `version`; `is_published`; cờ `needs_review` cho nội dung khung). Cột `cycles.plan_due_on` (hạn nộp kế hoạch, không bắt buộc) và ô nhập ở form chu kỳ.
- Service: danh sách và tìm kiếm (người thường chỉ thấy bản đã xuất bản), tạo nháp, sửa (bản đã xuất bản tăng phiên bản khi nội dung đổi), xuất bản và gỡ, có audit. Chỉ `guides.manage` (Ban Điều phối).
- Màn hình: **Hướng dẫn 5S** (năm bước 5S như bản demo, tìm kiếm, lọc loại, thẻ loại khu vực), chi tiết tài liệu (markdown hiển thị bằng phần tử React, không chèn HTML), thêm và sửa tài liệu, **Thư viện ảnh mẫu** (ảnh đạt và chưa đạt của tiêu chí theo loại khu vực, lọc S1 đến S5), **Tài khoản và thông báo** (thông tin tài khoản, đổi mật khẩu, bật tắt email).
- Nội dung khung trong seed cấu hình: 7 mục theo các bước của Hướng dẫn thực hiện 5S v1.0, chỉ đề mục và mô tả ngắn, lưu nháp, gắn "Chờ duyệt nội dung". Dữ liệu mẫu xuất bản sẵn để chạy thử.
- Thông báo: job `alerts` chạy thêm bước nhắc hạn nộp kế hoạch (trước hạn theo `remind_before_days`, đúng ngày, một lần sau hạn) cho trưởng đơn vị và đầu mối của đơn vị chưa nộp, không gửi lặp. Email bổ sung cho nhắc hạn, việc khắc phục mới, kết quả chấm mới (công bố kiểm tra, duyệt hoặc trả phiếu tự đánh giá). Hạn tự đánh giá đã nhắc qua cảnh báo `late_self_assessment` từ P06.
- Zalo: giữ interface `ZaloNotifier` và `NullZaloNotifier`; viết `docs/integrations/zalo.md` (điều kiện OA, ZNS, duyệt template, số điện thoại, D10, D14).
- Hướng dẫn: `docs/user-guide/huong-dan-thong-bao.md`.
**File chính:** `src/server/db/schema/guides.ts`, `src/server/services/guides.ts`, `src/server/actions/guides.ts`, `src/server/jobs/deadline-reminders.ts`, `src/server/notify/email.ts`, `src/server/seed/guides.ts`, `src/components/guides/*`, `src/app/(app)/{guides,account}/**`.
**Migration mới:** `0015_guides_plan_due.sql`.
**Test:** 145 pass / 0 fail. Mới: quản lý tài liệu (quyền, nháp ẩn với người thường, tìm không phân biệt hoa thường, ký tự đặc biệt không phá truy vấn, video bắt buộc https, ảnh mẫu bắt buộc ảnh, tăng phiên bản, audit); nội dung khung idempotent và duyệt khi xuất bản; nhắc hạn kế hoạch đúng người nhận, đúng mốc, không lặp, đơn vị đã nộp không bị nhắc; mỗi loại thông báo của P09 gửi email, tắt email thì chỉ còn thông báo trong ứng dụng; mốc nhắc (unit). `pnpm db:reset`, `lint`, `typecheck`, `build`: qua. Chạy `next start`: thành viên mở được Hướng dẫn, chi tiết, thư viện ảnh mẫu, tài khoản; bị 403 ở thêm tài liệu; Ban Điều phối mở được thêm và sửa.
**Quyết định kỹ thuật đã đưa ra:**
- Video chỉ nhận đường dẫn (YouTube, Google Drive); chưa nhận tải tệp video vì kho ảnh hiện chỉ xử lý ảnh và gói Vercel giới hạn dung lượng.
- Xuất bản nội dung khung được coi là Ban Điều phối đã duyệt (bỏ cờ chờ duyệt).
- Hạn nộp kế hoạch đặt ở chu kỳ, để trống thì không nhắc.
**Còn tồn:** Kiểm tra giao diện 375px bằng trình duyệt tự động làm ở P12 (môi trường này không có trình duyệt); bố cục dùng lưới tự co và đã có quy tắc màn hình hẹp của bản demo.
**Cần chủ dự án quyết:** nội dung chi tiết các bước 5S do nhà trường cung cấp; D10 (Zalo).

### P08 - Dashboard, đóng kỳ, báo cáo - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Bảng `cycle_results` (một dòng mỗi đơn vị và mỗi khu vực của kỳ, điểm, xếp loại, nhóm, hạng, số đơn vị trong nhóm, `needs_improvement`). Trigger chặn sửa phiếu, mục chấm, ảnh minh chứng, kết quả của kỳ đã đóng và chặn mở lại kỳ (BR-33).
- Domain thuần: chọn phiếu chính thức (BR-17, đọc `official_score_source`), xếp hạng trong cùng nhóm (BR-32, đồng hạng cùng số), nhãn học kỳ và giai đoạn để so sánh.
- Service đóng kỳ: xem trước và đóng trong một transaction, xác nhận 2 bước bằng cách gõ mã kỳ, gắn `is_official`, ghi `cycle_results`, phát sự kiện `CycleClosed` báo trưởng đơn vị và đầu mối, ghi nhật ký. `PreviousPeriodResolver` giờ dùng phiếu chính thức thật.
- Dashboard theo docs/06 mục 2: toàn trường (Ban Điều phối, Lãnh đạo) và đơn vị (trưởng đơn vị, đầu mối, thành viên). Khối dự báo để chỗ trống cho P11.
- Báo cáo kỳ: trang xem, 4 file Excel (bảng điểm, xếp hạng, khắc phục, thẻ đỏ) và PDF tổng kết A4 font Be Vietnam Pro. Lớp xuất tách riêng (`ReportExporter`, `ExcelReport`, `SummaryPdf`) để thay theo mẫu nhà trường (D9). Phạm vi đơn vị theo quyền `reports.export`.
- Dữ liệu mẫu: 6 kỳ tháng đã đóng (Tháng 6 đến Tháng 11/2026), điểm tăng dần, Khoa Nhiệt thấp hơn ở xưởng và phòng thí nghiệm.
- Hướng dẫn: `docs/user-guide/dong-ky-bao-cao.md`.
**File chính:** `src/server/db/schema/results.ts`, `src/server/domain/results/*`, `src/server/services/{cycle-close,dashboard,reports}.ts`, `src/server/reports/*`, `src/app/(app)/{page.tsx,reports,cycles/[id]/close}`, `src/app/api/reports/**`, `src/components/{dashboard,results}/*`, `src/server/seed/demo-history.ts`.
**Migration mới:** `0013_cycle_results.sql`, `0014_cycle_close_guard.sql`.
**Test:** 140 pass / 0 fail. Mới: test domain chọn phiếu chính thức, xếp hạng theo nhóm, học kỳ; test tích hợp đóng kỳ (hạng đúng trong nhóm, sau đóng không sửa phiếu, mục chấm, ảnh, không đóng lần 2, không mở lại), tham số `self_only`, báo cáo và dashboard đúng phạm vi đơn vị, Excel và PDF tạo được, thành viên bị chặn xuất báo cáo. Chạy `next start`: Ban Điều phối thấy tổng quan toàn trường, nút Đóng kỳ, trang xem trước, tải 4 Excel và PDF (dấu tiếng Việt đúng); trưởng khoa và thành viên thấy tổng quan Khoa Nhiệt; lãnh đạo thấy toàn trường; người không có quyền bị 403 ở trang đóng kỳ và báo cáo.
**Quyết định kỹ thuật đã đưa ra:**
- Kỳ chưa đóng không xuất báo cáo (trả 400); dashboard đơn vị dùng điểm tạm tính cho kỳ đang mở.
- Hạng đồng điểm dùng chung số hạng (1, 1, 3).
- Khu vực không có phiếu chính thức không được xếp hạng và được liệt kê ở màn hình xem trước.
**Còn tồn:** Mẫu báo cáo chính thức chờ D9. Khối dự báo làm ở P11.

### P07 - Thẻ đỏ - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Bảng `red_tags` (mã `TD-{năm}-{số}` từ sequence, ảnh bắt buộc qua `media_id NOT NULL`, CHECK quyết định đủ trường khi đã xử lý, CHECK ngày xử lý không trước ngày dán); trạng thái Mới dán → Chờ quyết định → Giữ lại / Chuyển nơi khác / Đã loại bỏ.
- Domain thuần `red-tag-rules` (chuyển trạng thái, hạn xem xét, tồn đọng). Service dán thẻ (BR-25: lưu ảnh qua `saveEvidence`, báo Trưởng đơn vị), chuyển chờ quyết định, quyết định xử lý kèm ngày thực tế (báo người dán, đóng cảnh báo liên quan).
- BR-26: job `alerts` thêm pha `redtag`, cảnh báo `red_tag_backlog` cho đầu mối và trưởng đơn vị khi thẻ còn mở quá `red_tag_review_days`. Setting này để trống theo D2 nên mặc định không cảnh báo và màn hình hiện thông báo cho Quản trị.
- Màn hình: **Thẻ đỏ** (tab Đang mở, Tồn đọng, Đã xử lý, Tất cả; lọc đơn vị, khu vực; bảng thẻ còn mở theo đơn vị), **Dán thẻ đỏ** cho điện thoại (camera sau, nén ảnh trên máy, chip lý do, nhớ khu vực bằng cookie), chi tiết thẻ (ảnh, thông tin, nút chờ quyết định, form quyết định).
- Nhãn in A6 PDF `/api/red-tags/{id}/label` bằng `@react-pdf/renderer`, font Be Vietnam Pro (OFL, `assets/fonts`) để hiện đủ dấu tiếng Việt, có ảnh vật dụng và ô ký quyết định.
- Menu **Thẻ đỏ** cho vai trò có quyền dán, quyết định hoặc xem dashboard. Quyền xem ảnh thẻ đỏ theo đơn vị.
- Dữ liệu mẫu: 4 thẻ ở Khoa Nhiệt (mới dán, chờ quyết định, đã loại bỏ), ngày dán lùi về trước.
- Hướng dẫn: `docs/user-guide/the-do.md`.
**File chính:** `src/server/db/schema/red-tags.ts`, `src/server/domain/red-tags/red-tag-rules.ts`, `src/server/services/red-tags.ts`, `src/server/actions/red-tags.ts`, `src/server/pdf/red-tag-label.tsx`, `src/app/api/red-tags/[id]/label/route.ts`, `src/app/(app)/red-tags/**`, `src/components/red-tags/red-tag-form.tsx`, `src/server/seed/demo-red-tags.ts`.
**Migration mới:** `0012_red_tags.sql`.
**Test:** 131 pass / 0 fail. Mới: 4 test domain; 3 test tích hợp: dán thẻ thiếu ảnh bị chặn, đơn vị khác bị chặn và không thấy thẻ, mã thẻ, thông báo, nhật ký; chờ quyết định rồi quyết định, thành viên và trưởng đơn vị khác không quyết định được, ngày xử lý trước ngày dán hoặc sau hôm nay bị chặn, quyết định một lần; hạn để trống không cảnh báo, hạn 14 ngày cảnh báo đúng ngày thứ 15, quét hai lần không trùng, quyết định thì cảnh báo đóng. `pnpm db:reset`, `lint`, `typecheck`, `build`: qua. Chạy `next start`: trưởng khoa và thành viên Khoa Nhiệt mở được 3 màn hình, nhãn PDF trả về đúng dấu; quản trị và kiểm tra viên bị 403, kiểm tra viên lấy nhãn bị 404; Ban Điều phối thấy thông báo D2 và bảng theo đơn vị.
**Quyết định kỹ thuật đã đưa ra:**
- Tồn đọng là cờ tính từ ngày dán và setting, không lưu trạng thái riêng; khi chưa chốt D2 thì không có thẻ tồn đọng.
- Số thứ tự thẻ chạy liên tục qua các năm (sequence chung), tiền tố là năm dán.
- Quyết định xử lý ghi một lần, không sửa; muốn đổi thì dán thẻ mới.
**Còn tồn:** Chưa có con số `red_tag_review_days` (D2). Dashboard đếm thẻ đỏ làm ở P08.

### P06 - Việc khắc phục, phúc tra, cảnh báo lõi - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Bảng `corrective_actions` (mã `KP-{kỳ}-{số}` từ sequence, index duy nhất một việc đang mở cho mỗi khu vực + tiêu chí + kỳ, CHECK người đóng khác người phụ trách, CHECK hạn bắt buộc trừ việc mua sắm), `corrective_action_updates`, `corrective_action_media` (ảnh trước/sau); `alerts` (khóa chống trùng `dedupe_key`), `alert_recipients` (Đã đọc), `notification_preferences`. `assessment_items.severity` cho phép người chấm đổi mức độ.
- Trigger DB `corrective_close_guard`: người thuộc đơn vị thực hiện không đóng được việc (lớp hai của BR-21), việc đã đóng không mở lại.
- Domain thuần: `deadline-resolver` (BR-19), `corrective-state` (BR-20), `escalation-rules` (BR-27: nhắc D−3, cảnh báo D, leo thang D+3/D+7, báo cáo tuần).
- Sinh việc (BR-18) qua sự kiện `SelfAssessmentApproved` và `InspectionPublished`: chép ảnh trước, mô tả gồm nhận xét, nguyên nhân, đề xuất; lần chấm lặp lại ghi "Lặp lại" thay vì tạo việc mới; báo đầu mối, trưởng đơn vị, người phụ trách; việc mua sắm báo Ban Điều phối chờ duyệt hạn.
- Đơn vị: ghi tiến độ, ảnh sau (tối đa 6), gửi đề nghị xác nhận (bắt buộc ảnh sau). Ban Điều phối: duyệt/gia hạn việc mua sắm, giao kiểm tra viên phúc tra, xác nhận Đạt với ngày hoàn thành thực tế (BR-36), yêu cầu làm lại có phần chưa đạt và hạn mới (BR-22). Tách quyền đóng việc (BR-23) dùng chung `duty-segregation.ts`.
- Cảnh báo: tiêu chí an toàn bị 1 điểm báo ngay (BR-29.5); job `alerts` quét theo lô có con trỏ (resolve → khắc phục quá hạn → chậm nộp tự đánh giá → người chấm chưa qua đào tạo), quét lại không trùng (BR-30); job `weekly-report`; email gửi sau commit qua Resend nếu có cấu hình, mỗi người tự tắt được; giao diện Zalo để sẵn (bản rỗng).
- Màn hình theo bản demo: **Khắc phục** (tab Đang mở, Quá hạn, Đang khắc phục, Chờ xác nhận, Chờ duyệt hạn, Đã đóng; lọc mức độ, đơn vị, khu vực, kỳ; thẻ việc có đếm ngày và ảnh trước/sau), chi tiết việc (ảnh trước/sau cạnh nhau, diễn biến, các form theo quyền), **Cảnh báo** (3 mức, Đã đọc, xem toàn trường, bảng quy tắc, bật tắt email). Huy hiệu số việc và số cảnh báo chưa đọc trên menu.
- Quyền xem ảnh: người phúc tra được giao chỉ xem ảnh trước/sau của việc đó.
- Dữ liệu mẫu: xưởng Khoa Nhiệt bị chấm thấp, sinh 7 việc ở đủ trạng thái (mới, đang làm, quá hạn 2 và 8 ngày, chờ xác nhận, làm lại, đã đóng) và chạy quét cảnh báo ngày hôm nay.
- Hướng dẫn: `docs/user-guide/khac-phuc-canh-bao.md`. Lệnh chạy job tay: `pnpm job alerts --date=YYYY-MM-DD`.
**File chính:** `src/server/db/schema/{corrective,alerts}.ts`, `src/server/domain/{corrective,alerts}/*`, `src/server/services/{corrective,alerts}.ts`, `src/server/jobs/{alert-sweep,weekly-report}.ts`, `src/server/notify/{email,zalo}.ts`, `src/server/events/handlers.ts`, `src/app/(app)/{corrective,alerts}/**`, `src/server/seed/demo-corrective.ts`.
**Migration mới:** `0010_corrective_alerts.sql`, `0011_corrective_close_guard.sql`.
**Test:** 124 pass / 0 fail. Mới: 11 test domain (hạn theo mức độ, chuyển trạng thái, leo thang trên ngày mô phỏng, khóa chống trùng); 9 test tích hợp: sinh việc từ kiểm tra và tự đánh giá, không trùng khi lặp lại; đổi mức độ sang an toàn còn 3 ngày; việc mua sắm chờ duyệt hạn; gửi xác nhận thiếu ảnh sau bị chặn; đơn vị và người thuộc đơn vị (có vai trò Ban Điều phối) không đóng được, trigger DB chặn; người chấm hoặc người duyệt kỳ này không phúc tra; làm lại tăng số lần trả; quét D−3, D, D+3 hai lần, D+7 đúng người nhận và không trùng; Đã đọc chỉ cho người nhận; cảnh báo an toàn tức thời; email bỏ qua người đã tắt và không gửi lại; người phúc tra chỉ xem ảnh của việc được giao. `pnpm db:reset`, `lint`, `typecheck`, `build`: qua. Chạy `next start` với tài khoản mẫu: Ban Điều phối, đầu mối, lãnh đạo, thành viên mở được Khắc phục và Cảnh báo; kiểm tra viên chưa được giao bị 404 ở chi tiết việc; quản trị bị 403 ở Khắc phục.
**Quyết định kỹ thuật đã đưa ra:**
- "Quá hạn" là cờ tính từ hạn, không phải trạng thái lưu trong DB.
- Ban Điều phối giao người phúc tra (kiểm tra viên có chứng nhận ngoài đơn vị); không giao thì Ban Điều phối tự phúc tra.
- Chỉ đầu mối và trưởng đơn vị (quyền `corrective.update`) cập nhật tiến độ, theo ma trận docs/05; thành viên chỉ xem.
- Ô đổi mức độ chỉ hiện khi tiêu chí bị 1 điểm (đúng ngưỡng sinh việc).
- Cảnh báo "người chấm chưa qua đào tạo" dựa trên `auditor_certified_at` cho tới khi có module đào tạo (P10).
- Khóa chống trùng cảnh báo = loại : đối tượng : mức : hạn, nên gia hạn hoặc làm lại sẽ cảnh báo lại theo hạn mới.
- Email gửi sau khi transaction commit (không chặn thao tác); bật tắt email ở trang Cảnh báo.
**Còn tồn:** chưa gửi thật qua Zalo (chưa có tài khoản OA, đã để sẵn giao diện).
**Cần chủ dự án quyết:** không có mục mới.

### P05 - Kiểm tra định kỳ, đột xuất, kiểm tra chéo - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Bảng `inspection_rounds` (đợt kiểm tra), `cross_check_pairs` (cặp chéo), `assessment_feedback` (ý kiến đơn vị); `assessments` thêm `inspection_round_id`, `published_at`, `published_by`, mỗi khu vực một phiếu trong một đợt.
- Phiếu kiểm tra tách riêng phiếu tự đánh giá (BR-13), trạng thái Chưa chấm → Đang chấm → Đã công bố → Có ý kiến phản hồi; trigger DB khóa dòng chấm và ảnh sau khi công bố.
- Điều kiện người chấm: kiểm tra viên đã có chứng nhận (BR-24) hoặc Ban Điều phối; không phải quản trị; không phụ trách khu vực; kiểm tra chéo không cùng đơn vị và không phụ trách đơn vị (BR-16); tách quyền chấm/duyệt/đóng (BR-23) dùng chung `duty-segregation.ts`, áp cả chiều ngược lại khi duyệt tự đánh giá.
- Ghép cặp chéo thuần `pairing.ts`: ưu tiên cùng nhóm so sánh, cân tải người chấm, tránh lặp cặp kỳ trước khi còn lựa chọn, trả lý do loại trừ; Ban Điều phối đổi người chấm trước khi tạo đợt.
- Công bố: chặn khi thiếu điểm, ảnh, nhận xét (điểm ≤ ngưỡng minh chứng) hoặc nguyên nhân/đề xuất (điểm 1); tính điểm và xếp loại; gắn cờ chênh lệch từng tiêu chí so với phiếu tự đánh giá đã nộp (BR-14).
- Ý kiến phản hồi trong `feedback_window_days` của chu kỳ, không đổi điểm (BR-15). Màn chênh lệch tổng điểm theo `large_gap_total`.
- Thông báo: giao chấm, công bố, đơn vị gửi ý kiến. Mục menu "Kiểm tra" cho Ban Điều phối, kiểm tra viên, đơn vị, lãnh đạo.
- Quyền xem ảnh: người được giao chấm xem ảnh khu vực đó; ảnh phiếu kiểm tra chưa công bố không hiện cho đơn vị.
- Dữ liệu mẫu: đợt định kỳ Khoa Nhiệt do kiểm tra viên mẫu chấm, Văn phòng đã công bố (65,15 so với tự đánh giá 78,79, 4 tiêu chí lệch lớn) và có ý kiến của Đầu mối; hai khu vực còn lại chưa chấm.
- Hướng dẫn `docs/user-guide/kiem-tra.md`.
**File chính:** `src/server/services/inspections.ts`, `src/server/services/assessment-core.ts`, `src/server/domain/cross-check/pairing.ts`, `src/server/authz/duty-segregation.ts`, `src/server/actions/inspections.ts`, `src/app/(app)/inspections/**`, `src/server/seed/demo-inspections.ts`.
**Migration mới:** `0008_inspections.sql`, `0009_inspection_lock_guard.sql` (custom, trigger).
**Test:** 104 pass / 0 fail. Mới: 7 test ghép cặp (9 đơn vị, ưu tiên cùng nhóm, loại người phụ trách, tránh cặp kỳ trước, không ghép được, người lập đợt, cân tải), 12 test tích hợp (BR-13 tách phiếu và máy trạng thái, chặn công bố và khóa DB, chỉ người được giao, ảnh trước/sau công bố, BR-24, quản trị, người phụ trách, BR-23 hai chiều kèm đúng câu thông báo, BR-16, BR-14, BR-15 đúng hạn/quá hạn/đơn vị khác). `db:reset`, `lint`, `typecheck`, `build`: qua. Chạy thử `next start`: Ban Điều phối mở đủ 6 trang; kiểm tra viên mở phiếu được giao, bị 403 ở lập đợt; Đầu mối xem phiếu đã công bố, bị 403 với phiếu chưa công bố và màn chênh lệch; lãnh đạo xem được.
**Quyết định kỹ thuật:**
- Trạng thái phiếu kiểm tra vẫn là varchar + CHECK như P04, không thêm pgEnum.
- Ngưỡng bắt buộc nhận xét dùng lại `evidence_required_max_score` (cùng ngưỡng bắt buộc ảnh), không thêm tham số mới.
- Người đang phụ trách khu vực bị loại với mọi loại kiểm tra, không chỉ kiểm tra chéo.
- Người đã được giao chấm một khu vực coi như đã "chấm" khi xét tách quyền, kể cả khi chưa nhập điểm.
- `registerCloseDutyChecker` để P06 cắm điều kiện "đã đóng việc khắc phục".
**Còn tồn:** Việc khắc phục từ kết quả kiểm tra sinh ở P06 qua sự kiện `InspectionPublished`. Cờ `is_official` đặt khi đóng kỳ (P08).
**Cần chủ dự án quyết:** Không.

### P04 - Engine tính điểm, tự đánh giá trên điện thoại, luồng duyệt - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Engine tính điểm thuần `score-calculator.ts` (BR-01..BR-03, BR-06: bỏ N/A, trọng số, làm tròn 2 chữ số, mẫu số 0 trả null), điểm theo nhóm S1..S5, xếp loại theo ngưỡng tham số (BR-04).
- Bảng `assessments` (dùng chung cho tự đánh giá và kiểm tra ở P05), `assessment_items`, `assessment_item_media`; CHECK không có điểm 0, N/A thì điểm rỗng; trigger khóa dòng chấm khi phiếu đã nộp/đang duyệt/đã duyệt.
- Mở phiếu: dùng đúng bộ tiêu chí gán cho chu kỳ (BR-07), tiêu chí so sánh kỳ trước tự N/A và khóa khi chưa có kỳ chính thức trước (BR-05, D12, nay dựa trên `is_official`).
- Màn hình chấm trên điện thoại theo demo: tab S1..S5, nút 46 px, điểm dự kiến và xếp loại ở đầu, tự lưu từng dòng (debounce 800 ms), giữ thay đổi trên máy khi mất mạng và gửi lại khi có mạng, chụp ảnh nén phía máy, ảnh có alt tự sinh.
- Quy tắc minh chứng: điểm ≤ ngưỡng (mặc định 2) cần ảnh; điểm 1 cần nguyên nhân, đề xuất và ảnh (BR-11, BR-12); danh sách thiếu sót có nút nhảy tới dòng.
- Luồng BR-10: Đầu mối chấm, Trưởng đơn vị xác nhận, Đầu mối nộp, Ban Điều phối duyệt hoặc trả lại có lý do và hạn sửa; gia hạn sửa; SoD: người chấm/nộp/xác nhận không tự duyệt (BR-23). Thông báo cho từng bước.
- Hàng đợi duyệt của Ban Điều phối có lọc theo trạng thái, đơn vị, loại khu vực; bảng tự đánh giá theo đơn vị; cột tự đánh giá trên trang tiến độ chu kỳ; mục menu "Tự đánh giá" (di động: "Chấm điểm").
- Siết quyền xem ảnh minh chứng theo phạm vi đơn vị (trước đây mọi người đăng nhập đều xem được).
- Dữ liệu mẫu: Khoa Nhiệt có phiếu Văn phòng đã duyệt, Phòng thí nghiệm chờ duyệt, Xưởng đang chấm dở, ảnh mẫu tự sinh.
- Hướng dẫn `docs/user-guide/tu-danh-gia.md`.
**File chính:** `src/server/domain/scoring/*`, `src/server/domain/assessment/*`, `src/server/db/schema/assessments.ts`, `src/server/services/self-assessments.ts`, `src/server/actions/self-assessments.ts`, `src/components/assessment/*`, `src/app/(app)/self-assessments/**`, `src/server/authz/media-access.ts`, `src/server/seed/demo-assessments.ts`.
**Migration mới:** `0006_assessments.sql`, `0007_assessment_lock_guard.sql` (custom, trigger).
**Test:** 85 pass / 0 fail. Mới: 12 test engine (ví dụ tính tay 75; 79,17; 31,25; ranh giới xếp loại), 7 test quy tắc dòng chấm và máy trạng thái, 9 test tích hợp (BR-05 kỳ đầu và kỳ sau, BR-07 hồi quy khi sửa trọng số bộ gốc, BR-01 từ chối 0, BR-10 đủ vòng nộp/trả/quá hạn/gia hạn/nộp lại/duyệt, trigger DB, BR-23, phạm vi xem), 1 test quyền xem ảnh. `db:reset`, `lint`, `typecheck`, `build`: qua. Chạy thử `next start`: đầu mối, trưởng khoa, Ban Điều phối, lãnh đạo mở đúng danh sách và phiếu; kiểm tra viên bị 403.
**Quyết định kỹ thuật:**
- `assessments.status` là varchar + CHECK theo `kind` thay vì pgEnum, vì tự đánh giá và kiểm tra có bộ trạng thái khác nhau.
- Khóa phiếu đã nộp bằng trigger DB ngoài kiểm tra ở service, để không lách được qua đường khác.
- Mọi chỉnh sửa sau khi Trưởng đơn vị xác nhận đều xóa xác nhận; phiếu bị trả lại sửa xong trở về Đang chấm.
- Ảnh minh chứng tự đánh giá lưu loại `before`, tối đa 6 ảnh mỗi dòng.
**Còn tồn:** Kiểm tra viên chưa xem được ảnh khu vực được phân công (đã xử lý ở P05). Việc khắc phục từ điểm 1 sinh ở P06 qua sự kiện `SelfAssessmentApproved`.
**Cần chủ dự án quyết:** Không.

### P03 - Chu kỳ, kế hoạch đơn vị, nhật ký 5 phút - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Bảng `cycles`, `cycle_criteria_sets`, `cycle_units`, `unit_plans`, `plan_schedules`, `daily_logs`, `notifications`; FK `media.cycle_id`; pgEnum loại kỳ, trạng thái chu kỳ, giai đoạn học kỳ, trạng thái kế hoạch, loại lịch, buổi; thêm thao tác audit `open`.
- Wizard 3 bước mở chu kỳ (thông tin + đơn vị, chọn bộ tiêu chí theo loại khu vực, hạn tự đánh giá và ngày kiểm tra); danh sách điều kiện chặn mở; khi mở: khóa bộ tiêu chí (BR-08), tạo kế hoạch Đang lập cho từng đơn vị, audit, phát sự kiện `CycleOpened`.
- Trang tiến độ chu kỳ (nộp/duyệt/sắp hạn/quá hạn), chỉnh hạn khi đang diễn ra.
- Kế hoạch đơn vị: lịch theo khu vực, lặp hằng tuần, nhóm theo tháng; nộp, duyệt, trả lại có lý do, nộp lại; máy trạng thái thuần `plan-state.ts`; SoD theo quyền (đầu mối không tự duyệt).
- Bus sự kiện đồng bộ (`src/server/events`) chạy trong cùng transaction; handler tạo thông báo trong ứng dụng.
- Nhật ký 5 phút trên điện thoại: mục kiểm theo tham số, buổi đầu/cuối, ảnh tùy chọn qua EvidenceStorage, ghi bù 7 ngày.
- `previousCycle()`, `hasOfficialPrevious()` (D12, BR-05 chuẩn bị cho P04).
- Dữ liệu mẫu: chu kỳ `DEMO-2026-2027-HK1` đang diễn ra, Khoa Nhiệt có kế hoạch đã nộp, 6 nhật ký.
- Hướng dẫn `docs/user-guide/chu-ky-ke-hoach.md`.
**File chính:** `src/server/db/schema/cycles.ts`, `src/server/services/{cycles,plans,daily-logs,previous-period}.ts`, `src/server/events/*`, `src/server/notify/notify.ts`, `src/server/domain/plans/plan-state.ts`, `src/server/actions/{cycles,plans,daily-log}.ts`, `src/app/(app)/{cycles,plans,daily-log}/**`, `src/server/seed/demo-cycle.ts`.
**Migration mới:** `0005_cycles_planning.sql`.
**Test:** 56 pass / 0 fail. Mới: chặn mở khi thiếu bộ tiêu chí; mở chu kỳ khóa bộ, tạo kế hoạch, audit, thông báo đúng đơn vị; không mở lại, không sửa thông tin sau khi mở; đầu mối không mở được; bộ đã gắn chu kỳ không xóa được; bộ sai loại khu vực bị từ chối; luồng nộp/trả/duyệt và các trường hợp cấm (đầu mối, trưởng đơn vị khác, Ban Điều phối không duyệt); lịch ngoài chu kỳ hoặc khu vực đơn vị khác bị từ chối; tóm tắt tiến độ; nhật ký ghi đè, ngoài đơn vị bị cấm, ngày tương lai và quá hạn ghi bù bị từ chối. `db:reset`, `lint`, `typecheck`, `build`: qua. Chạy thử `next start` với 4 tài khoản mẫu: Ban Điều phối, trưởng khoa, thành viên, lãnh đạo mở đúng màn hình; Ban Điều phối bị 403 ở Nhật ký, trưởng khoa bị 403 ở Chu kỳ.
**Quyết định kỹ thuật đã đưa ra:**
- Bảng `notifications` tạo sớm ở P03 (chỉ trong ứng dụng); P06 thêm email và tùy chọn nhận.
- Điều kiện nộp kế hoạch: có ít nhất 1 lịch và mọi khu vực có người phụ trách.
- Tham số mới `daily_log_items` và `self_assessment_default_days` (30); nội dung 5 mục nhật ký cần Ban Điều phối xác nhận.
- Cột tự đánh giá trên trang tiến độ sẽ thêm ở P04.
- `hasOfficialPrevious()` trả false cho tới khi P08 có `cycle_results`.
- Thành viên xem kế hoạch đơn vị mình ở chế độ chỉ đọc.
**Còn tồn:** không.
**Cần chủ dự án quyết:** nội dung 5 mục nhật ký 5 phút.

### P02 - Bộ tiêu chí, checklist, import Excel - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Bảng `criteria_sets`, `criteria`; pgEnum `criteria_set_status`, `five_s`, `severity`; FK `media.criterion_id`.
- BR-08 chặn 2 lớp: service khóa hàng `FOR UPDATE` rồi từ chối nếu bộ đã khóa; trigger Postgres `criteria_locked_guard` chặn INSERT/UPDATE/DELETE tiêu chí của bộ `locked`, trigger `criteria_sets_locked_guard` chặn mở khóa, đổi thông tin hoặc xóa bộ đã khóa.
- Màn hình Ban Điều phối: danh sách phiên bản theo 9 loại khu vực, tạo, nhân bản (copy tiêu chí và ảnh mẫu), khóa, xóa bản nháp; sửa tiêu chí (mã, nhóm suy từ mã, nội dung, điểm tối đa, trọng số, ghi chú, severity, so với kỳ trước, xác nhận liên đơn vị); ảnh mẫu đạt/không đạt qua EvidenceStorage; sắp xếp kéo thả trong nhóm S (có nút lên/xuống cho điện thoại); cảnh báo BR-09 > 40 tiêu chí; xem trước checklist dạng điện thoại theo giao diện bản demo.
- Import Excel: `src/config/criteria-import.ts`, `src/server/services/criteria-import.ts` (tự tìm dòng tiêu đề, bỏ sheet Tổng hợp, bỏ dòng nhóm/tổng, suy nhóm S, `compares_previous`, severity theo từ khóa, đối chiếu số kỳ vọng, transaction, chạy thử), `scripts/import-criteria.ts` in bảng duyệt; màn hình `/criteria/import` dùng chung hàm.
- Dữ liệu mẫu: 9 bộ `DEMO-HK1-2026-2027`, 152 tiêu chí "[DỮ LIỆU MẪU]". Mã trùng bản demo HTML dùng lại nội dung demo, còn lại "[DỮ LIỆU MẪU] Tiêu chí Sxx - chờ import"; mỗi bộ đúng 1 S53 so với kỳ trước; xưởng và PTN có tiêu chí An toàn.
- Hướng dẫn `docs/user-guide/import-tieu-chi.md`.
**File chính:** `src/server/db/schema/criteria.ts`, `src/server/services/criteria.ts`, `src/server/services/criteria-import.ts`, `src/server/domain/criteria/infer.ts`, `src/server/seed/demo-criteria.ts`, `src/server/actions/criteria.ts`, `src/app/(app)/criteria/**`, `src/components/criteria/*`, `tests/Fixtures/*`.
**Migration mới:** `0003_criteria.sql`, `0004_criteria_lock_guard.sql`.
**Test:** 43 pass / 0 fail. Mới: BR-08 chặn ở service và ở trigger (kể cả mở khóa, xóa bộ khóa); nhân bản độc lập; quyền chỉ Ban Điều phối; mã trùng/sai dạng; sắp xếp; BR-09 cảnh báo; importer với fixture Excel (bỏ Tổng hợp, đếm 6/4, nhóm, An toàn, so với kỳ trước, chạy thử không ghi, nhãn trùng bị từ chối); seed mẫu đúng 152 và idempotent; suy luận từ khóa, BR-02 điểm 0 thành N/A. `db:reset`, `lint`, `typecheck`, `build`: qua. Chạy thử `next start`: Ban Điều phối mở được 5 màn hình bộ tiêu chí; đầu mối và quản trị bị 403.
**Quyết định kỹ thuật đã đưa ra:**
- Ảnh mẫu khi nhân bản dùng chung bản ghi media (ảnh bất biến), không chép file.
- Quản trị hệ thống không có quyền `criteria.manage` theo docs/05, nên không vào được Bộ tiêu chí.
- Nhãn phiên bản không trùng trong cùng loại khu vực.
**Còn tồn:** chưa có file Excel thật của nhà trường; tên sheet và tên cột trong config là dự đoán, cần chỉnh khi có file.
**Cần chủ dự án quyết:** D3, D4 vẫn mở (đã làm theo đề xuất mặc định).

### P01 - Người dùng, phân quyền, đơn vị, khu vực - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Bảng `units`, `area_types`, `areas`, `area_assignments` (một bản ghi mở mỗi khu vực, có CHECK khoảng ngày), `roles`, `permissions`, `role_permissions` (có cột phạm vi global/unit/assigned), `user_roles`; FK `user.unit_id` và `media.area_id`. pgEnum `unit_type`, `risk_level`, `permission_scope` + nhãn tiếng Việt.
- Seed idempotent (upsert theo `code`): 7 vai trò + 32 quyền theo ma trận docs/05, 9 loại khu vực (tổng 152 tiêu chí kỳ vọng), 9 đơn vị, 23 khu vực khởi tạo (5 khu vực công cộng của P-QTDT để trống người phụ trách → hiện "Thiếu người phụ trách"). Seed mẫu: 7 tài khoản `@demo.local`, Khoa Nhiệt có trưởng khoa và đầu mối mẫu.
- `src/server/authz`: `loadActor()` nạp vai trò + quyền từ DB, `can()/assertCan()/authorize()`, `scopeToActor()`, `orgViewScope()/scopeOrgView()`, `requirePagePerm()` trả 403 qua `forbidden()`.
- Service `responsibleOn(areaId, ngày)`; đổi người phụ trách có ngày hiệu lực, tự đóng bản ghi cũ bằng `effective_to` = ngày trước đó, chặn chèn ngược ngày, khóa dòng khi đổi.
- Màn hình: Người dùng (lọc đơn vị/vai trò/trạng thái, tạo, sửa, khóa, nhiều vai trò, cảnh báo vừa Quản trị vừa Ban Điều phối, đặt lại mật khẩu tạm), Đơn vị (theo Khoa/Phòng/Trung tâm, gán trưởng đơn vị và đầu mối 5S), Khu vực (lọc, tạo, sửa, đổi người phụ trách, lịch sử), Cảnh báo cấu hình (thiếu người phụ trách, quá `max_areas_per_person`), Tham số hệ thống (admin, kiểm tra giá trị bằng Zod), Nhật ký thao tác (admin + Ban Điều phối, lọc đối tượng/thao tác/người/ngày, phân trang).
- Menu lọc theo quyền của 7 vai trò; chân sidebar hiện vai trò.
**File chính:** `src/server/db/schema/org.ts`, `src/server/authz/*`, `src/server/seed/org.ts`, `src/server/services/{areas,units,users,roles,settings-admin,audit-query}.ts`, `src/server/actions/admin.ts`, `src/app/(app)/{admin,units,areas,config-warnings,audit}/**`, `src/components/ui/action-form.tsx`.
**Migration mới:** `0002_org_rbac.sql`.
**Test:** 27 pass / 0 fail. Mới: seed đúng 9 đơn vị/9 loại/23 khu vực, ma trận quyền trong DB khớp docs/05, seed chạy lại không nhân đôi; khu vực công cộng thiếu người phụ trách bị từ chối; lịch sử phụ trách theo ngày; đầu mối Khoa Nhiệt mở khu vực Khoa Điện bị 403; đầu mối chỉ giao việc trong đơn vị mình; cảnh báo cấu hình; đổi vai trò và đổi tham số có audit trước/sau; menu đúng cho 7 vai trò. `pnpm db:reset`, `lint`, `typecheck`, `build`: qua. Chạy thử `next start` bằng tài khoản mẫu: admin vào được mọi màn hình quản trị; đầu mối bị 403 ở Người dùng, Tham số, Nhật ký và ở khu vực của đơn vị khác; kiểm tra viên chỉ thấy Trang chủ; lãnh đạo xem khu vực toàn trường.
**Quyết định kỹ thuật đã đưa ra:**
- Đầu mối 5S của đơn vị lưu ở cột `units.coordinator_user_id` (đúng tên cột docs/03), hiển thị là "Đầu mối 5S".
- Gán trưởng đơn vị/đầu mối ở màn hình Đơn vị **không tự cấp vai trò** (vì `roles.assign` chỉ thuộc quản trị); hệ thống cảnh báo nếu người được chọn chưa có vai trò.
- Phạm vi xem đơn vị/khu vực: toàn trường với vai trò có quyền điều hành toàn trường (Ban Điều phối, lãnh đạo, quản trị); đơn vị mình với trưởng đơn vị, đầu mối, thành viên. Kiểm tra viên xem khu vực được giao từ P05.
**Còn tồn:** không.
**Cần chủ dự án quyết:** không có mục mới.

### P00 - Khởi tạo, nền móng - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Khung Next.js 16 (App Router, TypeScript strict + `noUncheckedIndexedAccess`), pnpm, Tailwind v4, font Be Vietnam Pro qua `next/font`, `lang="vi"`.
- Lớp DB: Drizzle (`casing: snake_case`), Neon Pool/WebSocket hoặc `pg` khi không phải Neon; `withTx()`; `drizzle.config.ts` dùng `DATABASE_URL_UNPOOLED`.
- Script `dev/build/lint/typecheck/test/e2e/db:generate/db:migrate/db:seed/db:reset`; `db:reset` từ chối nhánh Neon `main` (có test).
- Better Auth: email + mật khẩu, session lưu DB, tắt đăng ký (`/sign-up` trả 400), rate limit đăng nhập 5 lần/phút lưu DB, chặn tài khoản bị khóa, ghi audit `login`; trang `/login` và `/change-password` tiếng Việt; bắt đổi mật khẩu lần đầu.
- `getActor()` cache theo request; `src/proxy.ts` chỉ kiểm tra cookie.
- `settings` + `getSetting()`/`readSetting()` có mặc định docs/09 mục 6; `audit_logs` + `auditLog(tx, ...)` + trigger chặn UPDATE/DELETE/TRUNCATE (BR-35); `media` + `evidence-storage` (sharp: xoay, ≤1600px, JPEG, bỏ GPS, giữ ngày chụp, sha256, thumbnail 400px, pathname theo docs/02) + `/api/media/[id]` (chỉ người đã đăng nhập); `job_runs` + `/api/cron/[job]` kiểm tra `CRON_SECRET` + `vercel.json` 3 cron UTC; `src/lib/labels.ts` (classification...).
- Layout `(app)` theo bản demo: sidebar, menu theo nhóm, menu di động dưới đáy, banner "DỮ LIỆU MẪU".
- PWA: `app/manifest.ts`, `public/sw.js` (cache app shell, không cache API/dữ liệu chấm), trang `/offline`.
- `docker-compose.yml` (Postgres 16), `vitest.config.mts` tách `unit` và `integration`; `scripts/create-admin.ts`.
**File chính:** `src/server/db/*`, `src/server/auth/index.ts`, `src/server/authz/actor.ts`, `src/server/media/evidence-storage.ts`, `src/server/jobs/*`, `src/server/settings/*`, `src/server/audit/audit-logger.ts`, `src/app/(app)/layout.tsx`, `src/app/(auth)/login/*`, `src/proxy.ts`, `scripts/*`.
**Migration mới:** `0000_init.sql`, `0001_audit_logs_append_only.sql`.
**Test:** 13 pass / 0 fail (`pnpm test`); `pnpm lint`, `pnpm typecheck`, `pnpm build`: qua. Kiểm tra tay bằng `next start`: chưa đăng nhập bị chuyển về `/login`; đăng nhập admin mẫu chuyển sang `/change-password`; `/api/cron/alerts` không có secret trả 401; `/api/auth/sign-up/email` bị từ chối.
**Quyết định kỹ thuật đã đưa ra:** ghi ở docs/02 mục 1.1 (driver `pg` cho Postgres thường, `proxy.ts` của Next 16, ảnh lưu đĩa khi chạy local, UI theo bản demo thay shadcn CLI, màu xanh lá của bản demo).
**Còn tồn (chưa làm được, lý do):**
- Chưa deploy Preview lên Vercel/Neon: chủ dự án dặn không tạo tài nguyên Vercel/Neon; đã kiểm thử trên Postgres 16 local. Hướng dẫn deploy viết ở P12 (`docs/deploy.md`).
- `failed_login_count` chưa tăng khi đăng nhập sai (Better Auth chưa có hook lỗi đăng nhập); đang chặn dò mật khẩu bằng rate limit 5 lần/phút. **Đã xử lý ở P12** (hook sau đăng nhập, setting `login_max_failed`).
**Cần chủ dự án quyết (đã ghi D-xx trong docs/10):** không có mục mới.
