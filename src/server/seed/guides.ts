import { inArray } from "drizzle-orm";
import type { DbOrTx } from "@/server/db";
import { guides } from "@/server/db/schema";

const NOTE = "Nội dung chi tiết: chờ nhà trường cung cấp và Ban Điều phối duyệt.";

/**
 * Nội dung khung (P09): chỉ đề mục và mô tả ngắn theo các bước của Hướng dẫn thực hiện 5S phiên bản 1.0.
 * Lưu dạng nháp, gắn cờ chờ duyệt; Ban Điều phối bổ sung và xuất bản. Idempotent theo seed_key, không ghi đè bản đã sửa.
 */
export const GUIDE_SKELETON: { key: string; title: string; summary: string; body: string }[] = [
  {
    key: "khung-01-khoi-dong",
    title: "Bước khởi động 5S tại đơn vị",
    summary: "Buổi khởi động 30 phút trong ngày đầu: mục tiêu, phân công và lịch thực hiện.",
    body: "## Mục đích\n\nThống nhất mục tiêu 5S, phân công người phụ trách từng khu vực và lịch thực hiện.\n\n## Thời lượng\n\n30 phút trong ngày đầu tiên.\n\n" + NOTE,
  },
  {
    key: "khung-02-hien-trang",
    title: "Chụp ảnh hiện trạng trước khi làm 5S",
    summary: "Chụp ảnh hiện trạng từng khu vực trong 2 ngày đầu để so sánh trước và sau.",
    body: "## Mục đích\n\nLưu lại hiện trạng để so sánh sau khi thực hiện 5S.\n\n## Thời gian\n\nTrong 2 ngày đầu.\n\n" + NOTE,
  },
  {
    key: "khung-03-s1",
    title: "S1 Sàng lọc: dán thẻ đỏ và phân loại",
    summary: "Dán thẻ đỏ vật dụng không cần thiết, phân loại giữ lại, chuyển nơi khác hoặc loại bỏ.",
    body: "## Việc cần làm\n\n- Dán thẻ đỏ vật dụng không cần thiết\n- Phân loại: giữ lại, chuyển nơi khác, loại bỏ\n\n" + NOTE,
  },
  {
    key: "khung-04-s2",
    title: "S2 Sắp xếp: sơ đồ A3, bảng vị trí dụng cụ, kẻ vạch",
    summary: "Mọi vật dụng có vị trí cố định, có nhãn, có sơ đồ bố trí.",
    body: "## Việc cần làm\n\n- Vẽ sơ đồ bố trí khu vực khổ A3\n- Làm bảng vị trí dụng cụ\n- Kẻ vạch vị trí và lối đi\n\n" + NOTE,
  },
  {
    key: "khung-05-s3",
    title: "S3 Sạch sẽ: tổng vệ sinh lần đầu và lịch duy trì",
    summary: "Tổng vệ sinh lần đầu, sau đó duy trì theo lịch vệ sinh.",
    body: "## Việc cần làm\n\n- Tổng vệ sinh lần đầu\n- Lập lịch vệ sinh duy trì\n\n" + NOTE,
  },
  {
    key: "khung-06-s4",
    title: "S4 Săn sóc: nội quy, ảnh chuẩn, SOP một trang",
    summary: "Chuẩn hóa bằng nội quy khu vực, ảnh trạng thái chuẩn và SOP một trang.",
    body: "## Việc cần làm\n\n- Nội quy khu vực\n- Ảnh trạng thái chuẩn treo tại chỗ\n- SOP một trang cho từng vị trí làm việc\n\n" + NOTE,
  },
  {
    key: "khung-07-s5",
    title: "S5 Sẵn sàng: kiểm tra 5 phút, nhật ký hằng ngày, báo cáo tuần",
    summary: "Duy trì kỷ luật bằng kiểm tra 5 phút đầu và cuối buổi, nhật ký hằng ngày và báo cáo tuần.",
    body: "## Việc cần làm\n\n- Kiểm tra 5 phút đầu buổi và cuối buổi\n- Ghi nhật ký 5S hằng ngày\n- Báo cáo tuần\n\n" + NOTE,
  },
];

export async function seedGuideSkeleton(conn: DbOrTx): Promise<void> {
  for (const [i, g] of GUIDE_SKELETON.entries()) {
    await conn
      .insert(guides)
      .values({ seedKey: g.key, title: g.title, summary: g.summary, body: g.body, category: "guide", needsReview: true, isPublished: false, sortOrder: (i + 1) * 10 })
      .onConflictDoNothing({ target: guides.seedKey });
  }
}

/** Dữ liệu mẫu: xuất bản nội dung khung (vẫn giữ cờ chờ duyệt) để màn hình Hướng dẫn có nội dung khi chạy thử. */
export async function publishGuideSkeletonForDemo(conn: DbOrTx): Promise<void> {
  await conn
    .update(guides)
    .set({ isPublished: true, publishedAt: new Date() })
    .where(inArray(guides.seedKey, GUIDE_SKELETON.map((g) => g.key)));
}
