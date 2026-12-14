import { and, eq, like } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { auditLogs, cycleUnits, cycles, guides, notifications, unitPlans, user } from "@/server/db/schema";
import { runDeadlineReminders } from "@/server/jobs/deadline-reminders";
import { dispatchPendingEmails, type EmailMessage } from "@/server/notify/email";
import { notifyInApp } from "@/server/notify/notify";
import { GUIDE_SKELETON, seedGuideSkeleton } from "@/server/seed/guides";
import { setEmailEnabled } from "@/server/services/alerts";
import { createGuide, getGuide, listGuides, setGuidePublished, updateGuide } from "@/server/services/guides";
import { inRollback, makeActor, unitId } from "./helpers";

const today = todayVN();

describe("Hướng dẫn 5S (P09, M12)", () => {
  it("Ban Điều phối tạo nháp, xuất bản, sửa tăng phiên bản; người khác chỉ thấy bản đã xuất bản", async () => {
    await inRollback(async (tx) => {
      const coord = await makeActor(tx, ["coordinator"], "P-QTDT", "Điều phối HD");
      const member = await makeActor(tx, ["member"], "K-DIEN", "Thành viên HD");
      const input = { title: "Cách kẻ vạch xưởng", category: "guide", summary: "Màu vạch và bề rộng", body: "## Màu vạch\n\n- Vàng: lối đi" };
      await expect(createGuide(tx, member, input)).rejects.toThrow(ForbiddenError);
      await expect(createGuide(tx, coord, { ...input, category: "video" })).rejects.toThrow();
      await expect(createGuide(tx, coord, { ...input, url: "http://khong-an-toan" })).rejects.toThrow();
      await expect(createGuide(tx, coord, { ...input, category: "sample_image" })).rejects.toThrow(ValidationError);

      const g = await createGuide(tx, coord, input);
      expect(g.isPublished).toBe(false);
      await expect(getGuide(tx, member, g.id)).rejects.toThrow(NotFoundError);
      expect((await listGuides(tx, member, { q: "kẻ vạch" })).map((x) => x.id)).not.toContain(g.id);
      expect((await listGuides(tx, coord, { q: "kẻ vạch" })).map((x) => x.id)).toContain(g.id);

      await setGuidePublished(tx, coord, g.id, true);
      await expect(setGuidePublished(tx, member, g.id, false)).rejects.toThrow(ForbiddenError);
      expect((await getGuide(tx, member, g.id)).isPublished).toBe(true);
      expect((await listGuides(tx, member, { q: "VẠCH" })).map((x) => x.id)).toContain(g.id);
      expect((await listGuides(tx, member, { q: "vạch", category: "faq" })).map((x) => x.id)).not.toContain(g.id);
      expect((await listGuides(tx, member, { q: "100%_" })).map((x) => x.id)).not.toContain(g.id);

      const v2 = await updateGuide(tx, coord, g.id, { ...input, body: input.body + "\n- Đỏ: vùng nguy hiểm" });
      expect(v2.version).toBe(2);
      const same = await updateGuide(tx, coord, g.id, { ...input, body: v2.body });
      expect(same.version).toBe(2);
      const audit = await tx.select().from(auditLogs).where(eq(auditLogs.auditableId, g.id));
      expect(audit.length).toBeGreaterThanOrEqual(4);
    });
  });

  it("nội dung khung: chỉ đề mục, nháp, chờ duyệt; seed chạy lại không nhân đôi", async () => {
    await inRollback(async (tx) => {
      await seedGuideSkeleton(tx);
      await seedGuideSkeleton(tx);
      const rows = await tx.select().from(guides).where(like(guides.seedKey, "khung-%"));
      expect(rows).toHaveLength(GUIDE_SKELETON.length);
      expect(rows.every((r) => r.needsReview && !r.isPublished)).toBe(true);
      const coord = await makeActor(tx, ["coordinator"], "P-QTDT");
      const published = await setGuidePublished(tx, coord, rows[0]!.id, true);
      expect(published.needsReview).toBe(false);
    });
  });
});

async function planCycle(tx: DbOrTx, dueOn: string, unitCodes: string[]) {
  const [c] = await tx
    .insert(cycles)
    .values({ code: `TEST-P09-${dueOn}`, name: "Kỳ nhắc hạn", periodType: "month", startsOn: addDaysISO(today, -10), endsOn: addDaysISO(today, 20), status: "open", planDueOn: dueOn })
    .returning();
  for (const code of unitCodes) await tx.insert(cycleUnits).values({ cycleId: c!.id, unitId: await unitId(tx, code) });
  return c!;
}

const deadlineNotes = (tx: DbOrTx, userId: string) =>
  tx.select().from(notifications).where(and(eq(notifications.userId, userId), like(notifications.type, "deadline_plan_%")));

describe("Nhắc hạn nộp kế hoạch và email (P09, BR-31)", () => {
  it("nhắc trưởng đơn vị và đầu mối của đơn vị chưa nộp, đúng mốc, không lặp", async () => {
    await inRollback(async (tx) => {
      const head = await makeActor(tx, ["unit_head"], "K-DIEN", "Trưởng khoa Điện NH");
      const focal = await makeActor(tx, ["unit_focal"], "K-DIEN", "Đầu mối Điện NH");
      const member = await makeActor(tx, ["member"], "K-DIEN", "Thành viên Điện NH");
      const otherHead = await makeActor(tx, ["unit_head"], "K-NHIET", "Trưởng khoa Nhiệt NH");
      const c = await planCycle(tx, addDaysISO(today, 2), ["K-DIEN", "K-NHIET"]);
      // Khoa Nhiệt đã nộp kế hoạch thì không nhắc.
      await tx.insert(unitPlans).values({ cycleId: c.id, unitId: await unitId(tx, "K-NHIET"), status: "submitted" });

      // Còn 5 ngày (ngoài 3 ngày nhắc trước) thì chưa nhắc.
      await runDeadlineReminders(addDaysISO(today, -3), tx);
      expect(await deadlineNotes(tx, head.id)).toHaveLength(0);

      await runDeadlineReminders(today, tx);
      await runDeadlineReminders(today, tx);
      const h = await deadlineNotes(tx, head.id);
      expect(h.map((n) => n.type)).toEqual(["deadline_plan_before"]);
      expect((await deadlineNotes(tx, focal.id)).map((n) => n.type)).toEqual(["deadline_plan_before"]);
      expect(await deadlineNotes(tx, member.id)).toHaveLength(0);
      expect(await deadlineNotes(tx, otherHead.id)).toHaveLength(0);

      await runDeadlineReminders(addDaysISO(today, 2), tx);
      await runDeadlineReminders(addDaysISO(today, 3), tx);
      await runDeadlineReminders(addDaysISO(today, 4), tx);
      expect((await deadlineNotes(tx, head.id)).map((n) => n.type).sort()).toEqual(["deadline_plan_before", "deadline_plan_due", "deadline_plan_overdue"]);

      // Nộp kế hoạch rồi thì thôi nhắc ở kỳ khác cùng đơn vị.
      const c2 = await planCycle(tx, today, ["K-DIEN"]);
      await tx.insert(unitPlans).values({ cycleId: c2.id, unitId: await unitId(tx, "K-DIEN"), status: "approved", approvedAt: new Date() });
      const before = (await deadlineNotes(tx, head.id)).length;
      await runDeadlineReminders(today, tx);
      expect(await deadlineNotes(tx, head.id)).toHaveLength(before);
    });
  });

  it("nhắc hạn, việc khắc phục mới, kết quả chấm mới gửi email; tắt email thì chỉ còn thông báo trong ứng dụng", async () => {
    await inRollback(async (tx) => {
      const on = await makeActor(tx, ["unit_focal"], "K-DIEN", "Nhận email");
      const off = await makeActor(tx, ["unit_head"], "K-DIEN", "Không nhận email");
      await setEmailEnabled(tx, off, false);
      const types = ["deadline_plan_due", "corrective_created", "inspection_published", "self_approved", "self_returned"];
      for (const type of types) await notifyInApp(tx, [on.id, off.id], { type, title: `Thử ${type}`, link: "/" });
      await notifyInApp(tx, [on.id], { type: "plan_submitted", title: "Không gửi email loại này", link: "/" });

      const sent: EmailMessage[] = [];
      await dispatchPendingEmails({ conn: tx, force: true, sender: async (m) => void sent.push(m) });
      const onMail = (await tx.query.user.findFirst({ where: eq(user.id, on.id) }))!.email;
      const offMail = (await tx.query.user.findFirst({ where: eq(user.id, off.id) }))!.email;
      expect(sent.filter((m) => m.to === onMail)).toHaveLength(types.length);
      expect(sent.filter((m) => m.to === offMail)).toHaveLength(0);
      const offInApp = await tx.select().from(notifications).where(eq(notifications.userId, off.id));
      expect(offInApp).toHaveLength(types.length);
    });
  });
});
