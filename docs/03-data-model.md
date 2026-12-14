# 03. Mô hình dữ liệu (thiết kế vật lý)

> Đây là bản chuyển từ mô hình logic ở Mục 9 tài liệu gốc sang bảng/cột cụ thể cho **Postgres (Neon) + Drizzle ORM**.
> Quy ước: mọi bảng có `id uuid primary key default gen_random_uuid()`, `created_at timestamptz default now()`, `updated_at timestamptz`. Bảng nghiệp vụ có `deleted_at timestamptz` (xóa mềm) trừ khi ghi khác. Tên cột snake_case trong DB, camelCase trong TS.
> Ánh xạ kiểu: `string(n)` → `varchar(n)`; `text` → `text`; `tinyint`/`int` → `smallint`/`integer`; `decimal(5,2)` → `numeric(5,2)` (đọc ra TS là string; chuyển sang number qua helper `toScore()`); `bool` → `boolean`; `json` → `jsonb`; `date` → `date`; `datetime` → `timestamptz`; `enum X` → `pgEnum` tên snake_case (VD `unit_type`).
> Agent được thêm cột kỹ thuật (index, cột cache) nhưng **không được bỏ** cột đã liệt kê. Thêm bảng/cột nghiệp vụ mới thì phải cập nhật file này trong cùng commit.

## 1. Tổ chức

### `units` - Đơn vị
| Cột | Kiểu | Ghi chú |
|---|---|---|
| code | string(20) unique | VD `K-CNTT`, `P-QTDT` |
| name | string | |
| type | enum UnitType | `faculty` (khoa), `office` (phòng), `center` (trung tâm) |
| head_user_id | FK users null | Trưởng đơn vị |
| coordinator_user_id | FK users null | Đầu mối 5S (Đội trưởng 5S) |
| is_active | bool | |

### `area_types` - Loại khu vực (= loại checklist)
| Cột | Kiểu | Ghi chú |
|---|---|---|
| code | string(30) unique | Xem 9 mã trong `09-seed-data.md` |
| name | string | |
| risk_level | enum RiskLevel | `high` (xưởng, PTN), `normal` |
| is_public_space | bool | `true` với Khu vực công cộng → bắt buộc có người phụ trách cá nhân |
| peer_group | string | Nhóm so sánh khi xếp hạng (VD `workshop`, `office`, `classroom`, `lab`, `public`, `storage`, `sport`) |

### `areas` - Khu vực
| Cột | Kiểu | Ghi chú |
|---|---|---|
| code | string(30) unique | VD `K-OTO-XUONG-01` |
| name | string | |
| unit_id | FK units | Đơn vị chịu trách nhiệm chính (đúng 1) |
| area_type_id | FK area_types | Quyết định checklist |
| notes | text null | VD ghi chú xưởng ô tô: gầm xe, dầu nhớt, lốp, ắc quy |
| is_active | bool | |

### `area_assignments` - Người phụ trách khu vực theo ngày hiệu lực
| Cột | Kiểu | Ghi chú |
|---|---|---|
| area_id | FK | |
| user_id | FK | |
| effective_from | date | |
| effective_to | date null | null = đang hiệu lực |
| assigned_by | FK users | |

Ràng buộc: tại một ngày bất kỳ, mỗi khu vực chỉ có tối đa 1 bản ghi hiệu lực. Truy vết trách nhiệm của một kỳ theo `effective_from/to`.

### `users`
Bảng `user` (và `session`, `account`, `verification`) do **Better Auth** sinh, thêm cột: `unit_id` (FK null), `phone` (null), `is_active`, `last_login_at`, `must_change_password` (bool), `auditor_certified_at` (null), `failed_login_count`.

### `roles`, `permissions`, `role_permissions`, `user_roles`
- `roles`: `code` (7 mã ở docs/05), `name`.
- `permissions`: `code` (VD `corrective.verify_close`), `name`, `scope` (`global` | `unit` | `assigned`) tương ứng ✔ / ◐ trong ma trận docs/05.
- `role_permissions`: (`role_id`, `permission_id`) unique.
- `user_roles`: (`user_id`, `role_id`) unique, `granted_by`, `granted_at`. Mọi thay đổi ghi audit.

## 2. Tiêu chí

### `criteria_sets` - Phiên bản bộ tiêu chí
| Cột | Kiểu | Ghi chú |
|---|---|---|
| area_type_id | FK | |
| version_label | string | VD `HK1-2026-2027` |
| status | enum CriteriaSetStatus | `draft`, `locked` |
| locked_by / locked_at | FK users null / datetime null | |
| cloned_from_id | FK criteria_sets null | |

Ràng buộc: tiêu chí của bộ `locked` không sửa được: chặn ở service **và** bằng trigger Postgres trên bảng `criteria` (kiểm tra `criteria_sets.status`).

### `criteria` - Tiêu chí
| Cột | Kiểu | Ghi chú |
|---|---|---|
| criteria_set_id | FK | |
| code | string(10) | VD `S11`, `S53`; unique trong set |
| group | enum FiveS | `S1`..`S5` |
| content | text | Dấu hiệu quan sát được |
| max_score | tinyint default 4 | |
| weight | decimal(5,2) | |
| evidence_note | text null | Cột ghi chú, bằng chứng |
| default_severity | enum Severity | `safety`, `housekeeping`, `procurement`; xem `04-business-rules.md` mục 4 |
| compares_previous | bool | `true` với tiêu chí kiểu S53 (cải thiện so với kỳ trước) |
| requires_cross_unit_confirmation | bool | VD tiêu chí "không có tai nạn, sự cố tại xưởng" (cần xác nhận của Y tế và P.QTĐT) |
| sort_order | int | |
| sample_pass_media_id / sample_fail_media_id | FK media null | Ảnh mẫu đạt / không đạt |

## 3. Chu kỳ và kế hoạch

### `cycles` - Chu kỳ 5S
| Cột | Kiểu | Ghi chú |
|---|---|---|
| code | string unique | VD `2026-2027-HK1` |
| name | string | |
| period_type | enum PeriodType | `semester`, `month` |
| starts_on / ends_on | date | |
| status | enum CycleStatus | `draft`, `open`, `closed` |
| feedback_window_days | tinyint | Số ngày đơn vị được gửi ý kiến sau khi công bố kết quả kiểm tra |
| semester_phase | string null | `early` / `mid` / `late` - phục vụ so sánh mùa vụ |

### `cycle_criteria_sets` - Phiên bản tiêu chí chốt cho chu kỳ
`cycle_id`, `area_type_id`, `criteria_set_id` (phải `locked`). Unique (cycle_id, area_type_id).

### `cycle_units` - Đơn vị tham gia chu kỳ
`cycle_id`, `unit_id`, `self_assessment_due_on`, `inspection_planned_on` (null).

### `unit_plans` - Kế hoạch đơn vị
| Cột | Kiểu | Ghi chú |
|---|---|---|
| cycle_id, unit_id | FK | Unique cặp |
| status | enum PlanStatus | `draft`, `submitted`, `approved`, `returned` |
| approved_by / approved_at | | Trưởng đơn vị |

### `plan_schedules` - Lịch trong kế hoạch
`unit_plan_id`, `area_id`, `kind` (`self_clean`, `self_check`, `five_minute_check`), `scheduled_on` (date), `note`.

### `daily_logs` - Nhật ký 5S hằng ngày (kiểm tra 5 phút đầu/cuối buổi)
`area_id`, `user_id`, `log_date`, `session` (`start`, `end`), `checked_items` (json: danh sách mục có/không), `note`, `media_id` null. Không tính vào điểm (xem D12).

## 4. Phiếu đánh giá

### `assessments` - Phiếu (tự đánh giá hoặc kiểm tra)
| Cột | Kiểu | Ghi chú |
|---|---|---|
| kind | enum AssessmentKind | `self`, `inspection` |
| inspection_type | enum InspectionType null | `periodic`, `surprise`, `cross` (chỉ khi kind = inspection) |
| inspection_round_id | FK null | Đợt kiểm tra |
| cycle_id, area_id | FK | |
| criteria_set_id | FK | Lưu cứng phiên bản tại thời điểm chấm |
| assessor_id | FK users | Người chấm |
| status | string | `SelfAssessmentStatus` hoặc `InspectionStatus` tùy kind |
| score | decimal(5,2) null | Điểm thang 100, tính bởi ScoreCalculator, cache khi nộp/công bố |
| classification | enum Classification null | |
| submitted_at, reviewed_by, reviewed_at, return_reason, return_deadline | | |
| unit_head_confirmed_by / _at | | Trưởng đơn vị xác nhận trước khi nộp (phiếu self) |
| strengths, improvements | text null | Phần kết luận cuối checklist |
| is_official | bool | Phiếu được dùng để tính điểm chính thức của kỳ (xem rules mục 3.4) |

### `assessment_items` - Dòng chấm
| Cột | Kiểu | Ghi chú |
|---|---|---|
| assessment_id, criterion_id | FK | Unique cặp |
| score | tinyint null | 1..4; null khi N/A hoặc chưa chấm |
| is_not_applicable | bool | **Trạng thái riêng, không dùng 0** |
| na_auto | bool | true nếu hệ thống tự đặt N/A (S53 kỳ đầu) |
| note | text null | |
| root_cause, proposed_action | text null | Bắt buộc khi score = 1 |
| large_gap_flag | bool | Chênh lệch tự đánh giá - kiểm tra ≥ ngưỡng |

### `assessment_item_media`
Bảng pivot `assessment_item_id` - `media_id`.

### `assessment_feedback` - Ý kiến phản hồi của đơn vị về kết quả kiểm tra
`assessment_id`, `user_id`, `content`, `submitted_at`. Không làm thay đổi điểm.

### `inspection_rounds` - Đợt kiểm tra
`cycle_id`, `type` (InspectionType), `name`, `planned_on`, `created_by`.

### `cross_check_pairs` - Cặp kiểm tra chéo
`inspection_round_id`, `inspector_unit_id`, `inspected_unit_id`, `inspector_user_id`. Ràng buộc: `inspector_unit_id <> inspected_unit_id`; người chấm không phụ trách khu vực nào của đơn vị được chấm.

### `cycle_results` - Kết quả chính thức khi đóng kỳ (P08)
`cycle_id`, `unit_id`, `area_id` null (null = dòng tổng hợp cấp đơn vị trong nhóm), `peer_group`, `score`, `classification`, `rank` null, `group_scores` (json S1..S5), `overdue_count`, `red_tag_backlog_count`, `official_assessment_id` null. Unique (cycle_id, unit_id, area_id, peer_group). Ghi một lần khi đóng kỳ, không sửa.

## 5. Khắc phục

### `corrective_actions`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| code | string unique | VD `KP-2026HK1-000123` |
| assessment_item_id | FK | Nguồn phát sinh |
| assessment_id, cycle_id, area_id, unit_id, criterion_id | FK | Denormalize để thống kê nhanh |
| severity | enum Severity | |
| due_on | date null | null với `procurement` chờ duyệt hạn |
| due_approved_by | FK null | Ban Điều phối duyệt hạn cho `procurement` |
| responsible_user_id | FK | Người phụ trách khu vực tại ngày phát sinh |
| status | enum CorrectiveStatus | |
| return_count | int default 0 | Số lần bị Yêu cầu làm lại |
| submitted_for_review_at | datetime null | |
| closed_by / closed_at | | **Không được trùng người với responsible_user_id và người của đơn vị thực hiện** |
| actual_completed_on | date null | **Bắt buộc khi đóng** - dữ liệu cho dự báo |
| description | text | Nội dung yêu cầu |

### `corrective_action_updates` - Nhật ký tiến độ
`corrective_action_id`, `user_id`, `type` (`progress`, `submit`, `approve`, `rework`, `extend`), `content`, `new_due_on` null.

### `corrective_action_media`
Pivot với `media` (kind `before` / `after`).

## 6. Thẻ đỏ

### `red_tags`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| code | string unique | |
| area_id, unit_id | FK | |
| item_name | string | |
| reason | text | |
| tagged_on | date | |
| tagged_by | FK users | |
| decision | enum RedTagDecision null | `keep`, `relocate`, `dispose` |
| decided_by / decided_at | | |
| processed_on | date null | Ngày xử lý thực tế |
| status | enum RedTagStatus | |
| media_id | FK | Ảnh bắt buộc |

## 7. Đào tạo (P1)

- `courses`: `code`, `name`, `audience` (enum TrainingAudience), `is_required_for_scoring` (bool), `deadline_days`.
- `course_materials`: `course_id`, `title`, `type` (`document`, `video`, `image`, `link`), `media_id`/`url`, `sort_order`.
- `quizzes`, `quiz_questions`, `quiz_options`: trắc nghiệm đơn giản, `pass_score`.
- `enrollments`: `course_id`, `user_id`, `status` (enum TrainingStatus), `score`, `completed_at`, `due_on`.

## 8. Dự báo, cảnh báo, thông báo

### `forecasts`
`cycle_id` (kỳ được dự báo), `area_id` null, `unit_id`, `scope` (`area`, `unit`), `five_s_group` null (null = điểm tổng), `predicted_score`, `ci_low`, `ci_high`, `predicted_classification`, `method` (`rule_v1`), `inputs_json`, `generated_at`.

### `risk_criteria` - Tiêu chí có nguy cơ lỗi lặp
`cycle_id`, `area_id`, `criterion_code`, `consecutive_fail_count`, `last_media_id`, `suggestion`.

### `alerts`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| type | enum AlertType | Xem rules mục 7 |
| level | enum AlertLevel | `remind`, `warning`, `escalated` |
| status | enum AlertStatus | |
| subject_type / subject_id | morph | Đối tượng gây cảnh báo |
| unit_id, area_id | FK null | |
| message | text | |
| due_reference_on | date null | |
| escalated_at | datetime null | |
| dedupe_key | string unique | Chống sinh trùng mỗi đêm |

### `alert_recipients`
`alert_id`, `user_id`, `read_at` null (bấm "Đã đọc"), `notified_channels` (json).

### `notifications` (thông báo in-app, kênh chính thức)
`user_id`, `type`, `title`, `body`, `link` (đường dẫn trong app), `read_at` null, `email_sent_at` null.

### `notification_preferences`
`user_id` unique, `email_enabled` (bool, mặc định true).

### `job_runs` (theo dõi cron)
`job`, `run_date` (date), `status` (`running`, `done`, `failed`), `cursor` jsonb null, `processed` int, `started_at`, `finished_at`, `error` text null. Unique (`job`, `run_date`).

### `settings`
`key` unique, `value` json, `updated_by`. Mọi thay đổi đều ghi audit (giá trị trước/sau).

## 9. Hệ thống

### `media`
`blob_pathname`, `blob_url` (không trả ra client), `thumb_url`, `kind`, `area_id`, `cycle_id`, `criterion_id` (null), `uploaded_by`, `taken_at`, `size_bytes`, `width`, `height`, `sha256` (unique theo ngữ cảnh). Xem `02-architecture.md` mục 4.

### `audit_logs` (append-only: không `deleted_at`; migration tạo trigger `BEFORE UPDATE OR DELETE` ném lỗi)
`user_id` null, `action` (`create`, `update`, `delete`, `submit`, `approve`, `return`, `score`, `publish`, `close`, `rework`, `lock`, `role_change`, `setting_change`, `login`), `auditable_type`, `auditable_id`, `before` jsonb, `after` jsonb, `ip`, `user_agent`, `created_at`. Index (`auditable_type`, `auditable_id`), (`user_id`, `created_at`).

### `guides` (M12)
`title`, `category` (`regulation`, `guide`, `sample_image`, `video`, `faq`), `body` (markdown), `media_id` null, `url` null, `version`, `is_published`.
