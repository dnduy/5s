import ExcelJS from "exceljs";
import { fmtVN } from "@/lib/dates";
import {
  FIVE_S,
  classificationLabels,
  correctiveStatusLabels,
  peerGroupLabel,
  redTagStatusLabels,
  severityLabels,
  type Classification,
} from "@/lib/labels";
import type { ReportData, correctiveRowsFor, redTagRowsFor } from "@/server/services/reports";
import { safeName, type ReportExporter, type ReportFile } from "./exporter";

export const EXCEL_KINDS = ["scores", "ranking", "corrective", "red-tags"] as const;
export type ExcelKind = (typeof EXCEL_KINDS)[number];

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const cls = (c: string | null) => (c ? classificationLabels[c as Classification] : "Chưa có điểm");

/** Khung chung: tiêu đề, dòng thông tin kỳ, bảng có tiêu đề cột đậm và cố định. */
abstract class ExcelReport implements ReportExporter {
  protected abstract title: string;
  protected abstract slug: string;
  protected abstract columns: { header: string; key: string; width: number }[];
  protected abstract rows(): Record<string, string | number | null>[];

  constructor(protected readonly d: ReportData) {}

  async render(): Promise<ReportFile> {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Hệ thống 5S HUEIC";
    const ws = wb.addWorksheet(this.title.slice(0, 31), { views: [{ state: "frozen", ySplit: 4 }] });
    ws.getCell("A1").value = this.title;
    ws.getCell("A1").font = { bold: true, size: 14 };
    ws.getCell("A2").value = `${this.d.cycle.name} (${this.d.cycle.code}), ${fmtVN(this.d.cycle.startsOn)} - ${fmtVN(this.d.cycle.endsOn)}${
      this.d.unitName ? `. Đơn vị: ${this.d.unitName}` : ""
    }`;
    ws.columns = this.columns.map((c) => ({ key: c.key, width: c.width }));
    const head = ws.getRow(4);
    this.columns.forEach((c, i) => (head.getCell(i + 1).value = c.header));
    head.font = { bold: true };
    head.eachCell((cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE7F3EC" } };
      cell.border = { bottom: { style: "thin" } };
    });
    for (const r of this.rows()) ws.addRow(r);
    const buf = await wb.xlsx.writeBuffer();
    return { filename: safeName(`${this.slug}-${this.d.cycle.code}.xlsx`), contentType: XLSX, body: Buffer.from(buf) };
  }
}

export class ScoresExcel extends ExcelReport {
  protected title = "Bảng điểm kỳ theo khu vực";
  protected slug = "bang-diem";
  protected columns = [
    { header: "Đơn vị", key: "unit", width: 28 },
    { header: "Mã khu vực", key: "areaCode", width: 16 },
    { header: "Khu vực", key: "area", width: 30 },
    { header: "Nhóm so sánh", key: "group", width: 20 },
    { header: "Điểm", key: "score", width: 9 },
    { header: "Xếp loại", key: "cls", width: 15 },
    ...FIVE_S.map((s) => ({ header: s, key: s, width: 8 })),
    { header: "Việc quá hạn", key: "overdue", width: 12 },
  ];
  protected rows() {
    return this.d.areaRows.map((a) => ({
      unit: a.unitName,
      areaCode: a.areaCode,
      area: a.areaName,
      group: peerGroupLabel(a.peerGroup),
      score: a.score,
      cls: cls(a.classification),
      ...Object.fromEntries(FIVE_S.map((s) => [s, a.groupScores[s]])),
      overdue: a.overdueCount,
    }));
  }
}

export class RankingExcel extends ExcelReport {
  protected title = "Xếp hạng đơn vị theo nhóm";
  protected slug = "xep-hang";
  protected columns = [
    { header: "Nhóm so sánh", key: "group", width: 24 },
    { header: "Hạng", key: "rank", width: 8 },
    { header: "Số đơn vị trong nhóm", key: "of", width: 12 },
    { header: "Đơn vị", key: "unit", width: 30 },
    { header: "Điểm", key: "score", width: 9 },
    { header: "Xếp loại", key: "cls", width: 15 },
    { header: "Điểm kỳ trước", key: "prev", width: 12 },
    { header: "Việc quá hạn", key: "overdue", width: 12 },
    { header: "Thẻ đỏ tồn", key: "tags", width: 11 },
  ];
  protected rows() {
    return this.d.unitRows.map((r) => ({
      group: peerGroupLabel(r.peerGroup),
      rank: r.rank,
      of: r.rankOf,
      unit: r.unitName,
      score: r.score,
      cls: cls(r.classification),
      prev: r.prevScore,
      overdue: r.overdueCount,
      tags: r.redTagBacklogCount,
    }));
  }
}

export class CorrectiveExcel extends ExcelReport {
  constructor(
    d: ReportData,
    private readonly list: Awaited<ReturnType<typeof correctiveRowsFor>>,
  ) {
    super(d);
  }
  protected title = "Danh sách khắc phục của kỳ";
  protected slug = "khac-phuc";
  protected columns = [
    { header: "Mã", key: "code", width: 22 },
    { header: "Đơn vị", key: "unit", width: 26 },
    { header: "Khu vực", key: "area", width: 26 },
    { header: "Tiêu chí", key: "crit", width: 10 },
    { header: "Nội dung", key: "desc", width: 44 },
    { header: "Mức độ", key: "sev", width: 12 },
    { header: "Trạng thái", key: "status", width: 16 },
    { header: "Hạn", key: "due", width: 12 },
    { header: "Hoàn thành", key: "done", width: 12 },
    { header: "Người phụ trách", key: "who", width: 22 },
  ];
  protected rows() {
    return this.list.map((c) => ({
      code: c.code,
      unit: c.unitName,
      area: c.areaName,
      crit: c.criterionCode,
      desc: c.description,
      sev: severityLabels[c.severity],
      status: correctiveStatusLabels[c.status],
      due: fmtVN(c.dueOn) || null,
      done: fmtVN(c.actualCompletedOn) || null,
      who: c.responsible,
    }));
  }
}

export class RedTagsExcel extends ExcelReport {
  constructor(
    d: ReportData,
    private readonly list: Awaited<ReturnType<typeof redTagRowsFor>>,
  ) {
    super(d);
  }
  protected title = "Thẻ đỏ trong kỳ";
  protected slug = "the-do";
  protected columns = [
    { header: "Mã thẻ", key: "code", width: 18 },
    { header: "Đơn vị", key: "unit", width: 26 },
    { header: "Khu vực", key: "area", width: 26 },
    { header: "Vật dụng", key: "item", width: 30 },
    { header: "Lý do", key: "reason", width: 30 },
    { header: "Ngày gắn", key: "on", width: 12 },
    { header: "Trạng thái", key: "status", width: 18 },
    { header: "Ngày xử lý", key: "done", width: 12 },
  ];
  protected rows() {
    return this.list.map((t) => ({
      code: t.code,
      unit: t.unitName,
      area: t.areaName,
      item: t.itemName,
      reason: t.reason,
      on: fmtVN(t.taggedOn),
      status: redTagStatusLabels[t.status],
      done: fmtVN(t.processedOn) || null,
    }));
  }
}
