# 05. Vai trò và phân quyền

## 1. Vai trò (mã lưu trong bảng `roles`)

| Mã role | Tên hiển thị | Phạm vi dữ liệu |
|---|---|---|
| `admin` | Quản trị hệ thống | Toàn hệ thống (cấu hình), **không chấm, không sửa điểm** |
| `coordinator` | Ban Điều phối 5S | Toàn trường |
| `unit_head` | Trưởng đơn vị | Đơn vị mình |
| `unit_focal` | Đầu mối 5S đơn vị (Đội trưởng 5S) | Đơn vị mình |
| `auditor` | Kiểm tra viên nội bộ | Khu vực được giao trong đợt kiểm tra |
| `member` | Thành viên đơn vị / sinh viên trực xưởng | Đơn vị mình, chỉ đọc + nhật ký 5S + đào tạo |
| `leadership` | Lãnh đạo nhà trường | Toàn trường, **chỉ xem** |

Một người có thể có nhiều role (ví dụ giảng viên vừa `member` vừa `auditor`). Khi đó vẫn phải tuân thủ tách quyền BR-23.

## 2. Ma trận quyền

Ký hiệu: ✔ được làm; ◐ chỉ trong phạm vi đơn vị mình hoặc khu vực được giao; ✖ không được làm.

| Quyền (permission) | admin | coordinator | unit_head | unit_focal | auditor | member | leadership |
|---|---|---|---|---|---|---|---|
| users.manage, roles.assign | ✔ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ |
| settings.manage | ✔ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ |
| units.manage, areas.manage | ✔ | ✔ | ✖ | ✖ | ✖ | ✖ | ✖ |
| areas.assign_responsible | ✔ | ✔ | ◐ | ◐ | ✖ | ✖ | ✖ |
| criteria.manage, criteria.lock | ✖ | ✔ | ✖ | ✖ | ✖ | ✖ | ✖ |
| cycles.manage, cycles.close | ✖ | ✔ | ✖ | ✖ | ✖ | ✖ | ✖ |
| plans.edit | ✖ | ✖ | ◐ | ◐ | ✖ | ✖ | ✖ |
| plans.approve | ✖ | ✖ | ◐ | ✖ | ✖ | ✖ | ✖ |
| self_assessment.edit, .submit | ✖ | ✖ | ✖ | ◐ | ✖ | ✖ | ✖ |
| self_assessment.confirm (trưởng đơn vị xác nhận trước nộp) | ✖ | ✖ | ◐ | ✖ | ✖ | ✖ | ✖ |
| self_assessment.review (duyệt/trả lại) | ✖ | ✔ | ✖ | ✖ | ✖ | ✖ | ✖ |
| inspections.schedule | ✖ | ✔ | ✖ | ✖ | ✖ | ✖ | ✖ |
| inspections.score | ✖ | ✔ | ✖ | ✖ | ◐ | ✖ | ✖ |
| inspections.feedback | ✖ | ✖ | ◐ | ◐ | ✖ | ✖ | ✖ |
| corrective.update (tiến độ, ảnh sau) | ✖ | ✖ | ◐ | ◐ | ✖ | ✖ | ✖ |
| corrective.verify_close | ✖ | ✔ | ✖ | ✖ | ◐ | ✖ | ✖ |
| corrective.approve_due (procurement) | ✖ | ✔ | ✖ | ✖ | ✖ | ✖ | ✖ |
| red_tags.create | ✖ | ✔ | ◐ | ◐ | ✖ | ◐ | ✖ |
| red_tags.decide | ✖ | ✔ | ◐ | ✖ | ✖ | ✖ | ✖ |
| training.manage | ✖ | ✔ | ✖ | ✖ | ✖ | ✖ | ✖ |
| training.learn | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| dashboard.school | ✖ | ✔ | ✖ | ✖ | ✖ | ✖ | ✔ |
| dashboard.unit | ✖ | ✔ | ◐ | ◐ | ✖ | ◐ | ✔ |
| reports.export | ✖ | ✔ | ◐ | ◐ | ✖ | ✖ | ✔ |
| audit.view | ✔ | ✔ | ✖ | ✖ | ✖ | ✖ | ✖ |
| guides.manage | ✖ | ✔ | ✖ | ✖ | ✖ | ✖ | ✖ |
| daily_log.write (nhật ký 5S hằng ngày) | ✖ | ✖ | ◐ | ◐ | ✖ | ◐ | ✖ |

## 3. Quy tắc bổ sung (bắt buộc có test)

1. **BR-23 tách quyền:** chấm / duyệt / đóng việc không gộp vào một tài khoản cho cùng khu vực trong cùng chu kỳ. `authorize()` trả từ chối kèm thông báo tiếng Việt: "Bạn đã [chấm/duyệt] khu vực này trong kỳ, không thể [thao tác] để bảo đảm tách quyền."
2. **Không chấm đơn vị mình khi kiểm tra chéo:** auditor có `unit_id` trùng đơn vị được chấm, hoặc đang phụ trách khu vực của đơn vị đó, thì bị loại.
3. **Đổi role, đổi người phụ trách đều ghi audit** (BR-34).
4. **Phạm vi đơn vị:** áp `scopeToActor(actor)` cho mọi danh sách; truy cập trực tiếp URL dữ liệu đơn vị khác phải ra 403.
5. **Admin không có quyền chấm** dù được gán thêm role khác. Nếu một người vừa `admin` vừa `coordinator`, cảnh báo ở màn hình gán quyền (không chặn).
