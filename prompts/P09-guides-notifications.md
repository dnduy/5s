# P09 - Hướng dẫn, thư viện mẫu, thông báo (M12)

**Phụ thuộc:** P08. **Đọc:** docs/03 (`guides`), BR-31.

## Prompt

```
Thực hiện giai đoạn P09 (M12) theo AGENTS.md. Trình bày kế hoạch trước.
```

## Việc cần làm

1. Schema + migration `guides`. Coordinator quản lý: quy định, hướng dẫn (markdown), ảnh mẫu, video (link hoặc file), FAQ; có version và trạng thái xuất bản.
2. Trang "Hướng dẫn 5S" cho mọi người: tìm kiếm, lọc theo loại; trang chi tiết đọc tốt trên mobile.
3. Thư viện ảnh mẫu: gom ảnh `sample_pass` / `sample_fail` của tiêu chí theo loại khu vực; lọc theo S1-S5.
4. Nội dung khung (trong `scripts/seed.ts`, đánh dấu cần Ban Điều phối duyệt): đề mục các bước theo Hướng dẫn thực hiện 5S phiên bản 1.0 (khởi động 30 phút ngày đầu; chụp hiện trạng 2 ngày đầu; S1 dán thẻ đỏ và phân loại; S2 sơ đồ A3, bảng vị trí dụng cụ, kẻ vạch; S3 tổng vệ sinh lần đầu và lịch duy trì; S4 nội quy, ảnh chuẩn, SOP một trang; S5 kiểm tra 5 phút đầu/cuối buổi, nhật ký hằng ngày, báo cáo tuần). **Chỉ tạo đề mục và mô tả ngắn từ tài liệu; nội dung chi tiết do nhà trường cung cấp.**
5. Thông báo nhắc lịch: hạn nộp kế hoạch, hạn tự đánh giá, có yêu cầu khắc phục mới, có kết quả chấm mới (in-app + email). Màn hình cá nhân bật/tắt email.
6. Hoàn thiện adapter Zalo ở mức interface + tài liệu `docs/integrations/zalo.md` (điều kiện ZNS, chưa bật) theo D10.

## Nghiệm thu

- [ ] Test: mỗi sự kiện ở bước 5 tạo notification đúng người nhận; tắt email thì không gửi mail nhưng vẫn có in-app.
- [ ] Trang hướng dẫn đọc tốt ở 375px.
