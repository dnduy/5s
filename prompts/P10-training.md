# P10 - Đào tạo nội bộ (M9, Quy trình 8) - P1

**Phụ thuộc:** P09. **Đọc:** docs/03 mục 7, BR-24, BR-29.6.

## Prompt

```
Thực hiện giai đoạn P10 (M9) theo AGENTS.md. Sau giai đoạn này, quyền chấm của kiểm tra viên
phải dựa trên kết quả khóa "Kiểm tra viên nội bộ" thay cho cờ auditor_certified_at (giữ cờ
để tương thích, đồng bộ khi hoàn thành khóa). Trình bày kế hoạch trước.
```

## Việc cần làm

1. Schema + migration: `courses`, `course_materials`, `quizzes`, `quiz_questions`, `quiz_options`, `enrollments`. pgEnum: `training_audience`, `training_status`.
2. 4 khóa khung (trong `scripts/seed.ts`, nội dung "[CẦN BIÊN SOẠN]"): 5S cơ bản (toàn thể + sinh viên trực xưởng); Trưởng đơn vị và đầu mối 5S; Kiểm tra viên nội bộ; Lãnh đạo (buổi hướng dẫn).
3. Giao khóa theo đối tượng/role/đơn vị, có hạn hoàn thành; người học xem tài liệu, làm bài kiểm tra, đạt `pass_score` thì `completed`.
4. Hoàn thành khóa "Kiểm tra viên nội bộ" thì set `auditor_certified_at`. **Chặn gán lịch chấm** cho người chưa hoàn thành (BR-24).
5. Cảnh báo `untrained_scorer` chuyển sang dựa trên `enrollments` (BR-29.6); thêm cảnh báo khóa quá hạn.
6. Báo cáo: ai đã học, chưa học, điểm, theo đơn vị.

## Nghiệm thu

- [ ] Test BR-24 dựa trên enrollment; BR-29.6; trạng thái `overdue` đúng.
- [ ] Làm bài kiểm tra trên mobile được.
