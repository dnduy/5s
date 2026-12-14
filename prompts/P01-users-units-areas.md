# P01 - Người dùng, phân quyền, đơn vị, khu vực (M1, M2)

**Phụ thuộc:** P00. **Đọc:** docs/03 (mục 1), docs/05, docs/09 (mục 1-3, 5), BR-23, BR-34.

## Prompt

```
Thực hiện giai đoạn P01 (M1 + M2) theo AGENTS.md. Đọc kỹ docs/05-roles-permissions.md và
docs/09-seed-data.md. Trình bày kế hoạch trước, chờ duyệt.
```

## Việc cần làm

1. Schema Drizzle + migration: `units`, `area_types`, `areas`, `area_assignments`, bổ sung cột cho bảng `user` của Better Auth, bảng `roles`/`permissions`/`role_permissions`/`user_roles` (unit_id, phone, is_active, last_login_at, auditor_certified_at).
2. pgEnum: `unit_type`, `risk_level` + nhãn tiếng Việt.
3. Seed (`scripts/seed.ts`, idempotent): 7 role + permission theo ma trận docs/05; 9 loại khu vực; 9 đơn vị, khu vực khởi tạo, 5 khu vực công cộng của P-QTDT. `scripts/seed-demo.ts` (chỉ APP_DEMO): tài khoản mẫu 7 vai trò.
4. Màn hình (App Router, Server Components + Server Actions):
   - Quản lý người dùng: danh sách, lọc theo đơn vị/role, tạo/sửa/khóa, gán nhiều role; cảnh báo khi một người vừa admin vừa coordinator.
   - Quản lý đơn vị: cây đơn vị, gán trưởng đơn vị và đầu mối 5S.
   - Quản lý khu vực: theo đơn vị; chọn loại khu vực; **bắt buộc người phụ trách khi `is_public_space`**; đổi người phụ trách phải có `effective_from` (đóng bản ghi cũ bằng `effective_to`).
   - Cảnh báo cấu hình: khu vực chưa có người phụ trách; một người phụ trách > N khu vực (tham số `max_areas_per_person`, mặc định 6).
   - Màn hình tham số (`settings`) cho admin, ghi audit giá trị trước/sau.
   - Màn hình tra cứu audit (admin, coordinator), lọc theo đối tượng, người, ngày.
5. `authorize()` + `scopeToActor()` cho units, areas, users (`src/server/authz`).
6. Service `responsibleOn(areaId, date): Promise<User | null>`.

## Nghiệm thu

- [ ] Seed tạo đúng 9 đơn vị, 9 loại khu vực (khớp bảng docs/09), các khu vực khởi tạo.
- [ ] Test: không tạo được khu vực PUBLIC khi thiếu người phụ trách; lịch sử người phụ trách đúng theo ngày; unit_focal đơn vị A không xem được khu vực đơn vị B (403); đổi role và đổi settings có audit.
- [ ] Menu hiển thị đúng theo 7 role (test snapshot hoặc assertSee).
