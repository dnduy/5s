# CLAUDE.md - Claude Code

@AGENTS.md

## Bổ sung riêng cho Claude Code

- File này import `AGENTS.md`; mọi quy tắc trong đó là bắt buộc.
- Mỗi lần nhận một prompt giai đoạn (`prompts/Pxx-*.md`), dùng **plan mode** trước: trình bày kế hoạch, chờ chủ dự án duyệt rồi mới sửa file.
- Dùng task list cho các việc trong giai đoạn; tick dần.
- Chỉ dùng subagent khi chủ dự án yêu cầu. Gợi ý: sau mỗi giai đoạn, chạy `prompts/R1-review.md` bằng một subagent độc lập để review.
- Lệnh thường dùng:
  ```bash
  pnpm dev
  pnpm test                       # toàn bộ
  pnpm vitest run -t "BR-21"      # chạy test theo mã quy tắc
  pnpm lint && pnpm typecheck
  pnpm db:generate                # drizzle-kit generate
  pnpm db:migrate                 # áp migration lên DATABASE_URL_UNPOOLED
  pnpm db:reset                   # chỉ DB local/nhánh dev
  pnpm tsx scripts/run-job.ts alerts --date=YYYY-MM-DD
  pnpm e2e                        # Playwright
  ```
- Không tự `git push`, không chạy `vercel --prod`, không chạy migrate lên nhánh Neon `main`. Chỉ commit khi chủ dự án yêu cầu hoặc khi prompt giai đoạn ghi rõ.
- Nên có MCP của Neon (để tạo/xóa nhánh test) và của Vercel nếu chủ dự án đã kết nối; không có thì dùng CLI `neonctl`, `vercel`.
- Gợi ý quyền (`.claude/settings.json`): cho phép `pnpm *`, `npx drizzle-kit generate`, `git status/diff/add/commit`; hỏi trước với `rm -rf`, `git push`, `vercel --prod`, `neonctl branches delete`, mọi lệnh có `DATABASE_URL` của nhánh `main`.
