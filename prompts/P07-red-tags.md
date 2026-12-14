# P07 - Quản lý thẻ đỏ (M8)

**Phụ thuộc:** P06. **Đọc:** docs/03 mục 6, BR-25, BR-26, D2.

## Prompt

```
Thực hiện giai đoạn P07 (M8) theo AGENTS.md. Hạn xem xét thẻ đỏ (red_tag_review_days) đang
chưa chốt (D2): khi null thì KHÔNG phát cảnh báo tồn đọng và hiện banner nhắc cấu hình.
Trình bày kế hoạch trước.
```

## Việc cần làm

1. Schema + migration `red_tags`. pgEnum: `red_tag_status`, `red_tag_decision`.
2. Mobile: dán thẻ đỏ nhanh (chọn khu vực, tên vật dụng, lý do, **ảnh bắt buộc**), sinh mã tự động.
3. Quyết định xử lý (unit_head hoặc coordinator): giữ lại / chuyển nơi khác / loại bỏ, kèm ngày xử lý thực tế.
4. Danh sách thẻ đỏ theo đơn vị/khu vực/trạng thái; đếm số tồn đọng theo đơn vị.
5. Bổ sung loại cảnh báo `red_tag_backlog` vào `runAlertSweep` (BR-26).
6. In nhãn thẻ đỏ (PDF khổ A6 có mã, khu vực, ngày dán) để dán thật lên vật dụng.

## Nghiệm thu

- [ ] Test BR-25 (chuyển trạng thái), BR-26 (null thì không cảnh báo; có giá trị thì cảnh báo đúng mốc).
- [ ] Dán thẻ trên điện thoại ≤ 4 thao tác chạm sau khi mở màn hình.
