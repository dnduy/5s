import { and, eq } from "drizzle-orm";
import { FIVE_S, type FiveS, type Severity } from "@/lib/labels";
import { criteriaImportConfig as cfg } from "@/config/criteria-import";
import type { DbOrTx } from "@/server/db";
import { areaTypes, criteria, criteriaSets } from "@/server/db/schema";
import { inferComparesPrevious, inferSeverity } from "@/server/domain/criteria/infer";
import { DEMO_CHECKLIST_TEXT } from "./demo-checklist-text";
import { AREA_TYPES } from "./org";

export const DEMO_CRITERIA_VERSION = "DEMO-HK1-2026-2027";
export const DEMO_PREFIX = "[DỮ LIỆU MẪU]";

export interface DemoCriterion {
  code: string;
  group: FiveS;
  content: string;
  weight: number;
  evidenceNote: string | null;
  defaultSeverity: Severity;
  comparesPrevious: boolean;
  sortOrder: number;
}

/** Số tiêu chí mỗi nhóm S: 16 → 3/3/3/3/4, 20 → 4/4/4/4/4 (tổng đúng số kỳ vọng ở docs/09). */
export function groupCounts(total: number): Record<FiveS, number> {
  const base = Math.floor(total / 5);
  const rest = total - base * 5;
  const out = {} as Record<FiveS, number>;
  FIVE_S.forEach((g, i) => (out[g] = base + (i >= 5 - rest ? 1 : 0)));
  return out;
}

/**
 * Bộ tiêu chí giả đủ số lượng cho một loại khu vực. Mã trùng bản demo dùng lại nội dung demo,
 * còn lại là "[DỮ LIỆU MẪU] Tiêu chí Sxx - chờ import" (docs/09 mục 4.8). Luôn có S53 so với kỳ trước.
 */
export function buildDemoCriteria(areaTypeCode: string, total: number): DemoCriterion[] {
  const demo = DEMO_CHECKLIST_TEXT[areaTypeCode] ?? [];
  const counts = groupCounts(total);
  const out: DemoCriterion[] = [];
  for (const g of FIVE_S) {
    const gi = g[1]!;
    const fromDemo = demo.filter(([code]) => code[1] === gi);
    const codes = new Set(fromDemo.map(([c]) => c));
    if (g === "S5") codes.add("S53");
    for (let i = 1; codes.size < counts[g]; i++) codes.add(`S${gi}${i}`);
    const sorted = [...codes].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)));
    sorted.forEach((code, idx) => {
      const d = fromDemo.find(([c]) => c === code);
      const text = d
        ? d[2]
        : code === "S53"
          ? "Điểm 5S cải thiện hoặc giữ ổn định so với kỳ trước"
          : `Tiêu chí ${code} - chờ import`;
      const note = d ? d[3] : code === "S53" ? "Kỳ đầu tiên chưa có kỳ trước nên hệ thống tự để Không áp dụng" : null;
      out.push({
        code,
        group: g,
        content: `${DEMO_PREFIX} ${text}`,
        weight: d ? d[1] : 2,
        evidenceNote: note,
        defaultSeverity: inferSeverity(`${text} ${note ?? ""}`, cfg.safetyKeywords).severity,
        comparesPrevious: inferComparesPrevious(code, text, {
          codes: cfg.comparesPreviousCodes,
          phrases: cfg.comparesPreviousPhrases,
        }),
        sortOrder: idx + 1,
      });
    });
  }
  return out;
}

/** Tạo 9 bộ tiêu chí mẫu (152 tiêu chí). Idempotent theo (loại khu vực, nhãn phiên bản). */
export async function seedDemoCriteria(conn: DbOrTx, createdBy: string | null): Promise<number> {
  let total = 0;
  for (const t of AREA_TYPES) {
    const type = await conn.query.areaTypes.findFirst({ where: eq(areaTypes.code, t.code) });
    if (!type) continue;
    const exists = await conn.query.criteriaSets.findFirst({
      where: and(eq(criteriaSets.areaTypeId, type.id), eq(criteriaSets.versionLabel, DEMO_CRITERIA_VERSION)),
    });
    if (exists) continue;
    const [set] = await conn
      .insert(criteriaSets)
      .values({ areaTypeId: type.id, versionLabel: DEMO_CRITERIA_VERSION, isDemo: true, createdBy })
      .returning();
    const items = buildDemoCriteria(t.code, t.expected);
    await conn.insert(criteria).values(items.map((c) => ({ ...c, criteriaSetId: set!.id })));
    total += items.length;
  }
  return total;
}
