import { describe, expect, it } from "vitest";
import { canViewMedia } from "@/server/authz/media-access";
import { areaByCode, inRollback, makeActor } from "./helpers";

describe("Quyền xem ảnh minh chứng theo phạm vi đơn vị (P04)", () => {
  it("đơn vị khác và kiểm tra viên không xem được ảnh khu vực; toàn trường và người tải lên thì được", async () => {
    await inRollback(async (tx) => {
      const area = await areaByCode(tx, "K-DIEN-XUONG");
      const uploader = await makeActor(tx, ["unit_focal"], "K-DIEN");
      const m = { areaId: area.id, uploadedBy: uploader.id };
      const sameUnit = await makeActor(tx, ["member"], "K-DIEN");
      const otherUnit = await makeActor(tx, ["unit_focal"], "K-NHIET");
      const auditor = await makeActor(tx, ["auditor"], "K-NHIET");
      const coord = await makeActor(tx, ["coordinator"], "P-QTDT");
      const lead = await makeActor(tx, ["leadership"]);
      expect(await canViewMedia(uploader, m, tx)).toBe(true);
      expect(await canViewMedia(sameUnit, m, tx)).toBe(true);
      expect(await canViewMedia(otherUnit, m, tx)).toBe(false);
      expect(await canViewMedia(auditor, m, tx)).toBe(false);
      expect(await canViewMedia(coord, m, tx)).toBe(true);
      expect(await canViewMedia(lead, m, tx)).toBe(true);
      expect(await canViewMedia(otherUnit, { areaId: null, uploadedBy: coord.id }, tx)).toBe(true);
      expect(await canViewMedia(null, { areaId: null, uploadedBy: coord.id }, tx)).toBe(false);
    });
  });
});
