import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { buildEvidencePathname, parseExifTakenAt, processImage } from "@/server/media/evidence-storage";

describe("evidence-storage", () => {
  it("đặt pathname đúng mẫu docs/02 mục 4 (giờ Việt Nam)", () => {
    const p = buildEvidencePathname({
      cycleCode: "2026-2027-HK1",
      areaCode: "K-OTO-XUONG-01",
      criterionCode: "S11",
      kind: "before",
      at: new Date("2026-11-20T01:02:03Z"),
      rand: "abc123",
    });
    expect(p).toBe("evidence/2026-2027-HK1/K-OTO-XUONG-01/S11/before_20261120_080203_abc123.jpg");
    expect(
      buildEvidencePathname({ cycleCode: "A", areaCode: "B", criterionCode: "C", kind: "redtag", at: new Date() }),
    ).toMatch(/^evidence\/A\/B\/C\/redtag_\d{8}_\d{6}_[0-9a-f]{12}\.jpg$/);
  });

  it("đọc ngày chụp từ EXIF", () => {
    const d = parseExifTakenAt(Buffer.from("xxDateTime\u00002027:03:12 08:30:00\u0000", "latin1"));
    expect(d?.toISOString()).toBe("2027-03-12T01:30:00.000Z");
    expect(parseExifTakenAt(undefined)).toBeNull();
  });

  it("xóa GPS, giữ ngày chụp, thu nhỏ ≤1600px và tạo thumbnail 400px", async () => {
    const input = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#7a9" } })
      .jpeg()
      .withExif({
        IFD0: { Make: "Test" },
        IFD2: { DateTimeOriginal: "2027:03:12 08:30:00" },
        IFD3: { GPSLatitudeRef: "N", GPSLatitude: "16/1 27/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "107/1 35/1 0/1" },
      })
      .toBuffer();
    const before = await sharp(input).metadata();
    expect(before.exif?.toString("latin1")).toContain("2027:03:12");

    const out = await processImage(input);
    const meta = await sharp(out.jpeg).metadata();
    expect(meta.exif).toBeUndefined();
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBe(1600);
    expect(out.takenAt?.toISOString()).toBe("2027-03-12T01:30:00.000Z");
    expect(out.sha256).toMatch(/^[0-9a-f]{64}$/);
    const t = await sharp(out.thumb).metadata();
    expect(Math.max(t.width ?? 0, t.height ?? 0)).toBe(400);
  });

  it("từ chối tệp không phải ảnh", async () => {
    await expect(processImage(Buffer.from("not an image"))).rejects.toThrow(/không phải ảnh/);
  });
});
