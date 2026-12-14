# 01. Đặc tả sản phẩm: HueIC 5S Digital

> Nguồn gốc: "Tài liệu mô tả kỹ thuật - Hệ thống quản lý hoạt động 5S - Trường Cao đẳng Công nghiệp Huế".
> File này là bản rút gọn cho AI coding agent. Gặp mâu thuẫn thì lấy `04-business-rules.md` làm chuẩn, và ghi câu hỏi vào `docs/10-open-decisions.md`.

## 1. Bài toán

Hiện nhà trường quản lý 5S bằng tệp Excel, ảnh minh chứng để trong thư mục chung, báo cáo gửi qua email/Zalo. Cách làm này có ba hạn chế:
1. Không theo dõi tập trung được hạn khắc phục và trạng thái phúc tra.
2. Sửa điểm không để lại vết kiểm toán.
3. Không có chuỗi dữ liệu theo thời gian nên không cảnh báo sớm được.

## 2. Mục tiêu sản phẩm

Ứng dụng web chạy trên máy tính và điện thoại, số hóa khép kín vòng đời một kỳ 5S:

```
Mở chu kỳ → Đơn vị lập kế hoạch → Tự đánh giá → Kiểm tra (định kỳ / đột xuất / chéo)
→ Sinh yêu cầu khắc phục → Khắc phục + ảnh sau → Phúc tra → Đóng việc
→ Xếp hạng, tổng kết → Dữ liệu lịch sử → Dự báo, cảnh báo kỳ sau
```

## 3. Bảy yếu tố bắt buộc (hệ thống phải phản ánh đủ)

1. **Tổ chức:** mỗi khu vực có đúng 1 đơn vị chịu trách nhiệm và 1 người phụ trách; quyền chấm và quyền duyệt phải rõ ràng.
2. **Tiêu chí:** quan sát được, chấm được, có ảnh mẫu đạt và ảnh mẫu không đạt.
3. **Kiểm soát 3 lớp:** tự đánh giá, kiểm tra của Ban Điều phối, kiểm tra đột xuất/chéo.
4. **Đào tạo:** chưa hoàn thành khóa kiểm tra viên thì không được giao quyền chấm.
5. **Minh chứng:** mọi điểm trừ phải có ảnh; khắc phục không có ảnh sau thì không tính.
6. **Thi đua:** điểm dẫn tới xếp hạng, không chỉ để lưu.
7. **Cải tiến:** tiêu chí rà soát mỗi học kỳ; lỗi lặp lại thì phải sửa tiêu chí hoặc nội dung đào tạo.

## 4. Phạm vi

- 5 khoa, 4 phòng/trung tâm và các khu vực chung do Phòng Quản trị Đầu tư phụ trách (xem `09-seed-data.md`).
- 9 loại checklist, tổng 152 tiêu chí, thang điểm 0-4 có trọng số, quy về thang 100.
- 7 vai trò người dùng (xem `05-roles-permissions.md`).

## 5. Danh sách module và mức ưu tiên

P0 = bắt buộc có ở bản đầu tiên; P1 = làm sau thí điểm; P2 = làm khi đã đủ dữ liệu.

| # | Module | Ưu tiên | Giai đoạn code |
|---|---|---|---|
| M1 | Quản trị hệ thống, phân quyền, tham số | P0 | P01 |
| M2 | Đơn vị, khu vực, người phụ trách | P0 | P01 |
| M3 | Bộ tiêu chí và checklist (phiên bản, khóa theo kỳ) | P0 | P02 |
| M4 | Lập kế hoạch và chu kỳ 5S | P0 | P03 |
| M5 | Tự đánh giá | P0 | P04 |
| M6 | Kiểm tra và chấm điểm (kiểm tra chéo là P1) | P0 | P05 |
| M7 | Khắc phục và phúc tra | P0 | P06 |
| M8 | Quản lý thẻ đỏ | P0 | P07 |
| M10 | Thống kê, báo cáo, xếp hạng | P0 | P08 |
| M12 | Hướng dẫn, thư viện mẫu, thông báo | P0 | P09 |
| M9 | Đào tạo nội bộ | P1 | P10 |
| M11 | Dự báo và cảnh báo | P1 (cảnh báo quá hạn và cảnh báo an toàn là P0) | P11 |
| - | P2: gợi ý cải tiến bằng AI, mã QR tại khu vực, liên kết dữ liệu tài sản xưởng | P2 | Không làm trong bộ prompt này |

> Lưu ý: cảnh báo quá hạn khắc phục và cảnh báo lỗi an toàn trong ngày là phần lõi của M7, nên làm ngay ở P06. Phần dự báo điểm mới để P11.

## 6. Yêu cầu phi chức năng

- **Mobile-first cho thao tác chấm:** nút chọn điểm lớn, chụp ảnh trực tiếp từ camera, không bắt nhập văn bản dài.
- **Desktop cho duyệt, thống kê, cấu hình.**
- **Nhật ký kiểm toán** cho mọi thao tác ảnh hưởng tới điểm: tạo, sửa, chấm, duyệt, đóng việc, đổi phân quyền, đổi tham số.
- **Ảnh minh chứng tự đặt tên và gắn thẻ** theo khu vực, kỳ, tiêu chí (thay cho cách đặt tên thủ công `TRUOC_[Tên khu vực]_[Ngày]`).
- **Bất biến lịch sử:** điểm của một kỳ luôn gắn với phiên bản tiêu chí tại thời điểm chấm, không đổi khi bộ tiêu chí kỳ sau được cập nhật.
- **Xuất báo cáo** Excel/PDF theo mẫu của nhà trường.
- **Giao diện 100% tiếng Việt có dấu.** Code, tên bảng, tên biến viết bằng tiếng Anh.
- **Dữ liệu cá nhân:** chỉ lưu thông tin cần thiết (họ tên, email công vụ, đơn vị, vai trò). Ảnh minh chứng là ảnh hiện trường; không cho upload ảnh chân dung vào phiếu chấm.
