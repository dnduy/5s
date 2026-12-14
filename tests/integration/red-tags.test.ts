import sharp from "sharp";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { alertRecipients, alerts, auditLogs, media, notifications, redTags, settings } from "@/server/db/schema";
import { canViewMedia } from "@/server/authz/media-access";
import { runAlertSweep } from "@/server/jobs/alert-sweep";
import { createRedTag, decideRedTag, holdRedTag, listRedTags, loadRedTag, taggableAreas } from "@/server/services/red-tags";
import { areaByCode, inRollback, makeActor } from "./helpers";

const today = todayVN();
const photo = () => sharp({ create: { width: 32, height: 24, channels: 3, background: "#c33" } }).jpeg().toBuffer();

async function setup(tx: DbOrTx) {
  const coord = await makeActor(tx, ["coordinator"], "P-QTDT", "Điều phối RT");
  const focal = await makeActor(tx, ["unit_focal"], "K-DIEN", "Đầu mối Điện RT");
  const head = await makeActor(tx, ["unit_head"], "K-DIEN", "Trưởng khoa Điện RT");
  const member = await makeActor(tx, ["member"], "K-DIEN", "Thành viên Điện RT");
  const otherMember = await makeActor(tx, ["member"], "K-NHIET", "Thành viên Nhiệt RT");
  const otherHead = await makeActor(tx, ["unit_head"], "K-NHIET", "Trưởng khoa Nhiệt RT");
  const area = await areaByCode(tx, "K-DIEN-XUONG");
  return { coord, focal, head, member, otherMember, otherHead, area };
}

async function setReviewDays(tx: DbOrTx, days: number | null) {
  await tx.insert(settings).values({ key: "red_tag_review_days", value: days }).onConflictDoUpdate({ target: settings.key, set: { value: days } });
}

describe("Thẻ đỏ (P07, BR-25, BR-26)", () => {
  it("dán thẻ cần ảnh, đúng đơn vị, sinh mã và báo Trưởng đơn vị", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const input = { areaId: s.area.id, itemName: "Máy khoan hỏng", reason: "Hỏng, chờ sửa" };
      await expect(createRedTag(tx, s.member, input, null, today)).rejects.toThrow(ValidationError);
      await expect(createRedTag(tx, s.member, { ...input, itemName: "" }, await photo(), today)).rejects.toThrow();
      await expect(createRedTag(tx, s.otherMember, input, await photo(), today)).rejects.toThrow(ForbiddenError);

      const t = await createRedTag(tx, s.member, input, await photo(), today);
      expect(t.code).toMatch(new RegExp(`^TD-${today.slice(0, 4)}-\\d{6}$`));
      expect(t.status).toBe("tagged");
      expect(t.unitId).toBe(s.area.unitId);

      const m = await tx.query.media.findFirst({ where: eq(media.id, t.mediaId) });
      expect(m?.kind).toBe("redtag");
      expect(await canViewMedia(s.focal, m!, tx)).toBe(true);
      expect(await canViewMedia(s.otherMember, m!, tx)).toBe(false);

      const notes = await tx.select().from(notifications).where(and(eq(notifications.userId, s.head.id), eq(notifications.type, "red_tag_new")));
      expect(notes.length).toBe(1);
      const audit = await tx.select().from(auditLogs).where(eq(auditLogs.auditableId, t.id));
      expect(audit.length).toBeGreaterThan(0);

      // Phạm vi xem: đơn vị khác không thấy.
      await expect(loadRedTag(tx, s.otherHead, t.id, today)).rejects.toThrow();
      const mine = await listRedTags(tx, s.focal, { view: "open" }, today);
      expect(mine.rows.map((r) => r.id)).toContain(t.id);
      const theirs = await listRedTags(tx, s.otherHead, { view: "all" }, today);
      expect(theirs.rows.map((r) => r.id)).not.toContain(t.id);
      expect((await taggableAreas(tx, s.member)).every((a) => a.unitId === s.area.unitId)).toBe(true);
    });
  });

  it("chờ quyết định rồi quyết định xử lý, kiểm ngày và quyền", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const tagDay = addDaysISO(today, -4);
      const t = await createRedTag(tx, s.member, { areaId: s.area.id, itemName: "Ghế gãy", reason: "Không dùng đến" }, await photo(), tagDay);
      await holdRedTag(tx, s.focal, t.id);
      expect((await loadRedTag(tx, s.focal, t.id, today)).status).toBe("pending_decision");
      await expect(holdRedTag(tx, s.focal, t.id)).rejects.toThrow();

      const ok = { decision: "dispose", processedOn: today, note: "Thanh lý" };
      await expect(decideRedTag(tx, s.member, t.id, ok, today)).rejects.toThrow(ForbiddenError);
      await expect(decideRedTag(tx, s.otherHead, t.id, ok, today)).rejects.toThrow(ForbiddenError);
      await expect(decideRedTag(tx, s.head, t.id, { ...ok, processedOn: addDaysISO(tagDay, -1) }, today)).rejects.toThrow(ValidationError);
      await expect(decideRedTag(tx, s.head, t.id, { ...ok, processedOn: addDaysISO(today, 1) }, today)).rejects.toThrow(ValidationError);

      await decideRedTag(tx, s.head, t.id, ok, today);
      const d = await loadRedTag(tx, s.head, t.id, today);
      expect(d.status).toBe("disposed");
      expect(d.decidedBy).toBe(s.head.id);
      expect(d.can.decide).toBe(false);
      await expect(decideRedTag(tx, s.coord, t.id, { ...ok, decision: "keep" }, today)).rejects.toThrow();
      const told = await tx.select().from(notifications).where(and(eq(notifications.userId, s.member.id), eq(notifications.type, "red_tag_decided")));
      expect(told.length).toBe(1);
    });
  });

  it("BR-26: chưa chốt hạn thì không cảnh báo; đã chốt thì cảnh báo đúng ngày, không trùng, tự đóng khi xử lý", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const tagDay = addDaysISO(today, -20);
      const t = await createRedTag(tx, s.member, { areaId: s.area.id, itemName: "Thùng carton cũ", reason: "Thừa so với nhu cầu" }, await photo(), tagDay);
      const ofTag = () => tx.select().from(alerts).where(and(eq(alerts.subjectType, "red_tag"), eq(alerts.subjectId, t.id)));

      await setReviewDays(tx, null);
      await runAlertSweep(today, { conn: tx });
      expect(await ofTag()).toHaveLength(0);
      const list = await listRedTags(tx, s.focal, { view: "backlog" }, today);
      expect(list.reviewDays).toBeNull();
      expect(list.rows).toHaveLength(0);

      await setReviewDays(tx, 14);
      // Ngày tagDay + 14 chưa quá hạn; ngày kế tiếp mới tồn đọng.
      await runAlertSweep(addDaysISO(tagDay, 14), { conn: tx });
      expect(await ofTag()).toHaveLength(0);
      await runAlertSweep(addDaysISO(tagDay, 15), { conn: tx });
      await runAlertSweep(addDaysISO(tagDay, 15), { conn: tx });
      const raised = await ofTag();
      expect(raised).toHaveLength(1);
      expect(raised[0]!.type).toBe("red_tag_backlog");
      const to = await tx.select().from(alertRecipients).where(eq(alertRecipients.alertId, raised[0]!.id));
      const ids = new Set(to.map((r) => r.userId));
      expect(ids.has(s.focal.id) && ids.has(s.head.id)).toBe(true);
      expect((await loadRedTag(tx, s.focal, t.id, today)).backlog).toBe(true);

      await decideRedTag(tx, s.head, t.id, { decision: "keep", processedOn: today }, today);
      const after = await ofTag();
      expect(after[0]!.resolvedAt).not.toBeNull();
      await runAlertSweep(today, { conn: tx });
      expect(await ofTag()).toHaveLength(1);
      expect((await tx.select().from(redTags).where(eq(redTags.id, t.id)))[0]!.status).toBe("keep");
    });
  });
});
