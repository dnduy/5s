import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { guideCategoryEnum } from "../enums";
import { createdAt, id, updatedAt } from "./_common";
import { user } from "./auth";
import { media } from "./system";

/**
 * Tài liệu hướng dẫn 5S (M12, docs/03). Ban Điều phối quản lý; người khác chỉ thấy bản đã xuất bản.
 * `version` tăng mỗi lần sửa nội dung bản đã xuất bản. `needs_review` đánh dấu nội dung khung chờ Ban Điều phối duyệt.
 */
export const guides = pgTable(
  "guides",
  {
    id: id(),
    title: varchar("title", { length: 200 }).notNull(),
    category: guideCategoryEnum("category").notNull(),
    /** Đoạn tóm tắt hiện trong danh sách. */
    summary: varchar("summary", { length: 500 }),
    body: text("body").notNull().default(""),
    mediaId: uuid("media_id").references(() => media.id),
    url: text("url"),
    version: integer("version").notNull().default(1),
    isPublished: boolean("is_published").notNull().default(false),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    needsReview: boolean("needs_review").notNull().default(false),
    sortOrder: smallint("sort_order").notNull().default(100),
    /** Khóa ổn định cho nội dung khung do seed tạo (để seed chạy lại không nhân đôi). */
    seedKey: varchar("seed_key", { length: 60 }).unique(),
    createdBy: uuid("created_by").references(() => user.id),
    updatedBy: uuid("updated_by").references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("guides_url_ck", sql`${t.url} is null or ${t.url} ~ '^https://'`),
    check("guides_version_ck", sql`${t.version} >= 1`),
    index("guides_list_idx").on(t.isPublished, t.category, t.sortOrder),
  ],
);
