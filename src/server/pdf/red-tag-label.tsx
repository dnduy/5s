import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";

const FONT_DIR = path.join(process.cwd(), "assets", "fonts");
let registered = false;
function registerFonts() {
  if (registered) return;
  Font.register({
    family: "BeVietnamPro",
    fonts: [
      { src: path.join(FONT_DIR, "BeVietnamPro-Regular.ttf") },
      { src: path.join(FONT_DIR, "BeVietnamPro-Bold.ttf"), fontWeight: "bold" },
    ],
  });
  // Không ngắt âm tiết tiếng Việt.
  Font.registerHyphenationCallback((w) => [w]);
  registered = true;
}

const RED = "#c62828";
const s = StyleSheet.create({
  page: { fontFamily: "BeVietnamPro", fontSize: 10, padding: 14, color: "#111" },
  frame: { border: `3pt solid ${RED}`, borderRadius: 6, padding: 10, flexGrow: 1 },
  head: { backgroundColor: RED, color: "#fff", padding: 6, marginBottom: 8, textAlign: "center" },
  title: { fontSize: 20, fontWeight: "bold", letterSpacing: 1 },
  school: { fontSize: 8 },
  code: { fontSize: 13, fontWeight: "bold", textAlign: "center", marginBottom: 6 },
  row: { flexDirection: "row", marginBottom: 4 },
  k: { width: 70, color: "#555" },
  v: { flex: 1, fontWeight: "bold" },
  photo: { height: 95, objectFit: "contain", marginVertical: 6 },
  foot: { marginTop: "auto", borderTop: "1pt solid #999", paddingTop: 6, fontSize: 8, color: "#444" },
  sign: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
});

export interface RedTagLabelData {
  code: string;
  itemName: string;
  reason: string;
  unitName: string;
  areaName: string;
  areaCode: string;
  taggedOn: string; // dd/MM/yyyy
  taggerName: string;
  reviewDue: string | null;
  photo: Buffer | null;
}

function Label({ d }: { d: RedTagLabelData }) {
  const rows: [string, string][] = [
    ["Vật dụng", d.itemName],
    ["Lý do", d.reason],
    ["Đơn vị", d.unitName],
    ["Khu vực", `${d.areaName} (${d.areaCode})`],
    ["Ngày dán", d.taggedOn],
    ["Người dán", d.taggerName],
    ["Hạn xem xét", d.reviewDue ?? "Chưa chốt"],
  ];
  return (
    <Document title={`Thẻ đỏ ${d.code}`} author="HUEIC 5S" language="vi">
      <Page size="A6" style={s.page}>
        <View style={s.frame}>
          <View style={s.head}>
            <Text style={s.title}>THẺ ĐỎ 5S</Text>
            <Text style={s.school}>Trường Cao đẳng Công nghiệp Huế</Text>
          </View>
          <Text style={s.code}>{d.code}</Text>
          {rows.map(([k, v]) => (
            <View key={k} style={s.row}>
              <Text style={s.k}>{k}</Text>
              <Text style={s.v}>{v}</Text>
            </View>
          ))}
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          {d.photo && <Image style={s.photo} src={d.photo} />}
          <View style={s.foot}>
            <Text>Quyết định: [ ] Giữ lại  [ ] Chuyển nơi khác  [ ] Loại bỏ</Text>
            <View style={s.sign}>
              <Text>Ngày xử lý: ....../....../........</Text>
              <Text>Trưởng đơn vị ký</Text>
            </View>
          </View>
        </View>
      </Page>
    </Document>
  );
}

export async function renderRedTagLabel(d: RedTagLabelData): Promise<Buffer> {
  registerFonts();
  return renderToBuffer(<Label d={d} />);
}
