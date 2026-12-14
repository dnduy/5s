import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { fmtNum, fmtVN } from "@/lib/dates";
import { FIVE_S, classificationLabels, fiveSLabels, peerGroupLabel, type Classification } from "@/lib/labels";
import { registerFonts } from "@/server/pdf/fonts";
import type { ReportData } from "@/server/services/reports";
import { safeName, type ReportExporter, type ReportFile } from "./exporter";

const GREEN = "#0E6B4F";
const s = StyleSheet.create({
  page: { fontFamily: "BeVietnamPro", fontSize: 9.5, padding: 32, color: "#1a1a1a", lineHeight: 1.4 },
  school: { fontSize: 8.5, color: "#555" },
  title: { fontSize: 16, fontWeight: "bold", color: GREEN, marginTop: 6 },
  sub: { fontSize: 9.5, color: "#444", marginBottom: 10 },
  h: { fontSize: 11.5, fontWeight: "bold", color: GREEN, marginTop: 12, marginBottom: 5 },
  kpis: { flexDirection: "row", gap: 8 },
  kpi: { flex: 1, border: "1pt solid #d6e5dc", borderRadius: 4, padding: 6 },
  kpiL: { fontSize: 8, color: "#555" },
  kpiV: { fontSize: 14, fontWeight: "bold" },
  tr: { flexDirection: "row", borderBottom: "0.5pt solid #ddd", paddingVertical: 3 },
  th: { flexDirection: "row", borderBottom: "1pt solid #888", paddingVertical: 3, fontWeight: "bold" },
  li: { marginBottom: 2 },
  foot: { position: "absolute", bottom: 18, left: 32, right: 32, fontSize: 7.5, color: "#777", flexDirection: "row", justifyContent: "space-between" },
});
const cls = (c: string | null) => (c ? classificationLabels[c as Classification] : "Chưa có điểm");

function SummaryDoc({ d }: { d: ReportData }) {
  return (
    <Document title={`Báo cáo tổng kết 5S ${d.cycle.code}`} author="Hệ thống 5S HUEIC">
      <Page size="A4" style={s.page}>
        <Text style={s.school}>TRƯỜNG CAO ĐẲNG CÔNG NGHIỆP HUẾ · BAN ĐIỀU PHỐI 5S</Text>
        <Text style={s.title}>Báo cáo tổng kết kỳ 5S: {d.cycle.name}</Text>
        <Text style={s.sub}>
          Mã kỳ {d.cycle.code}, từ {fmtVN(d.cycle.startsOn)} đến {fmtVN(d.cycle.endsOn)}
          {d.cycle.closedAt ? `, đóng ngày ${fmtVN(d.cycle.closedAt)}` : ""}
          {d.unitName ? `. Phạm vi: ${d.unitName}` : ". Phạm vi: toàn trường"}
        </Text>

        <View style={s.kpis}>
          <View style={s.kpi}>
            <Text style={s.kpiL}>Điểm trung bình</Text>
            <Text style={s.kpiV}>{fmtNum(d.overall)}</Text>
            <Text>{cls(d.overallClass)}</Text>
          </View>
          {d.comparisons.map((c) => (
            <View style={s.kpi} key={c.key}>
              <Text style={s.kpiL}>So với {c.label.toLowerCase()}</Text>
              <Text style={s.kpiV}>{c.delta === null ? "-" : `${c.delta >= 0 ? "+" : ""}${fmtNum(c.delta)}`}</Text>
              <Text>{c.cycle ? `${c.cycle.name}: ${fmtNum(c.score)}` : "Chưa có dữ liệu"}</Text>
            </View>
          ))}
        </View>

        <Text style={s.h}>Điểm theo từng chữ S</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {FIVE_S.map((k) => (
            <View key={k} style={{ flex: 1 }}>
              <Text style={s.kpiL}>{fiveSLabels[k]}</Text>
              <Text style={{ fontWeight: "bold" }}>{fmtNum(d.groupScores[k])}</Text>
            </View>
          ))}
        </View>

        <Text style={s.h}>Điểm mạnh</Text>
        {d.strengths.length ? (
          d.strengths.map((k) => (
            <Text key={k} style={s.li}>
              • {fiveSLabels[k]} đạt {fmtNum(d.groupScores[k])} điểm.
            </Text>
          ))
        ) : (
          <Text>Chưa có chữ S nào đạt mức Tốt (từ {d.thresholds.good} điểm).</Text>
        )}

        <Text style={s.h}>Cần cải thiện</Text>
        {d.weakS.map((k) => (
          <Text key={k} style={s.li}>
            • {fiveSLabels[k]} chỉ đạt {fmtNum(d.groupScores[k])} điểm.
          </Text>
        ))}
        {d.weakCriteria.map((c) => (
          <Text key={c.code} style={s.li}>
            • Tiêu chí {c.code} {c.content}: bị chấm 1 đến 2 điểm ở {c.times} khu vực.
          </Text>
        ))}
        {d.needsImprovement.length > 0 && (
          <Text style={s.li}>• Đơn vị xếp loại Cần cải thiện: {d.needsImprovement.map((u) => `${u.unitName} (${peerGroupLabel(u.peerGroup)})`).join(", ")}.</Text>
        )}
        {!d.weakS.length && !d.weakCriteria.length && !d.needsImprovement.length && <Text>Không có điểm cần cải thiện nổi bật.</Text>}

        <Text style={s.h}>Khắc phục quá hạn và thẻ đỏ tồn đọng</Text>
        <Text>
          Việc khắc phục quá hạn tại thời điểm đóng kỳ: {d.overdue}. Thẻ đỏ quá mốc xem xét: {d.redTagBacklog}.
        </Text>

        <Text style={s.h}>Xếp hạng trong từng nhóm</Text>
        <View style={s.th}>
          <Text style={{ width: 110 }}>Nhóm</Text>
          <Text style={{ width: 40 }}>Hạng</Text>
          <Text style={{ flex: 1 }}>Đơn vị</Text>
          <Text style={{ width: 50, textAlign: "right" }}>Điểm</Text>
          <Text style={{ width: 80, paddingLeft: 8 }}>Xếp loại</Text>
          <Text style={{ width: 50, textAlign: "right" }}>Quá hạn</Text>
        </View>
        {d.unitRows.map((r) => (
          <View key={`${r.unitId}-${r.peerGroup}`} style={s.tr} wrap={false}>
            <Text style={{ width: 110 }}>{peerGroupLabel(r.peerGroup)}</Text>
            <Text style={{ width: 40 }}>{r.rank ? `${r.rank}/${r.rankOf}` : "-"}</Text>
            <Text style={{ flex: 1 }}>{r.unitName}</Text>
            <Text style={{ width: 50, textAlign: "right" }}>{fmtNum(r.score)}</Text>
            <Text style={{ width: 80, paddingLeft: 8 }}>{cls(r.classification)}</Text>
            <Text style={{ width: 50, textAlign: "right" }}>{r.overdueCount}</Text>
          </View>
        ))}

        <View style={s.foot} fixed>
          <Text>Ngưỡng xếp loại: từ {d.thresholds.excellent} Xuất sắc, từ {d.thresholds.good} Tốt, từ {d.thresholds.pass} Đạt.</Text>
          <Text render={({ pageNumber, totalPages }) => `Trang ${pageNumber}/${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

/** Báo cáo tổng kết kỳ (PDF). Thay template bằng cách viết class khác cùng giao diện ReportExporter (D9). */
export class SummaryPdf implements ReportExporter {
  constructor(private readonly d: ReportData) {}
  async render(): Promise<ReportFile> {
    registerFonts();
    const body = await renderToBuffer(<SummaryDoc d={this.d} />);
    return { filename: safeName(`tong-ket-5s-${this.d.cycle.code}.pdf`), contentType: "application/pdf", body: Buffer.from(body) };
  }
}
