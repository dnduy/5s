// BR-32: xếp hạng chỉ trong cùng peer_group. Thuần, không import db.
import { round2 } from "@/server/domain/scoring/score-calculator";
import { FIVE_S, type FiveS } from "@/lib/labels";

export interface AreaResult {
  unitId: string;
  areaId: string;
  peerGroup: string;
  score: number | null;
  groupScores: Record<FiveS, number | null>;
}

export interface UnitGroupResult {
  unitId: string;
  peerGroup: string;
  /** Trung bình điểm chính thức các khu vực của đơn vị trong nhóm; null nếu không khu vực nào có điểm. */
  score: number | null;
  groupScores: Record<FiveS, number | null>;
  areaCount: number;
  rank: number | null;
  rankOf: number;
}

function mean(xs: number[]): number | null {
  return xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
}

/** Gộp điểm khu vực thành điểm đơn vị theo từng nhóm, rồi xếp hạng kiểu thi đấu (1, 2, 2, 4) trong nhóm. */
export function rankByPeerGroup(rows: readonly AreaResult[]): UnitGroupResult[] {
  const byKey = new Map<string, AreaResult[]>();
  for (const r of rows) {
    const k = `${r.peerGroup}\u0000${r.unitId}`;
    byKey.set(k, [...(byKey.get(k) ?? []), r]);
  }
  const out: UnitGroupResult[] = [];
  for (const list of byKey.values()) {
    const scored = list.filter((r) => r.score !== null);
    const groupScores = {} as Record<FiveS, number | null>;
    for (const g of FIVE_S) groupScores[g] = mean(scored.map((r) => r.groupScores[g]).filter((v): v is number => v !== null));
    out.push({
      unitId: list[0]!.unitId,
      peerGroup: list[0]!.peerGroup,
      score: mean(scored.map((r) => r.score!)),
      groupScores,
      areaCount: list.length,
      rank: null,
      rankOf: 0,
    });
  }
  const groups = new Set(out.map((r) => r.peerGroup));
  for (const g of groups) {
    const inGroup = out.filter((r) => r.peerGroup === g && r.score !== null).sort((a, b) => b.score! - a.score!);
    inGroup.forEach((r, i) => {
      r.rank = i > 0 && inGroup[i - 1]!.score === r.score ? inGroup[i - 1]!.rank : i + 1;
    });
    for (const r of out) if (r.peerGroup === g) r.rankOf = inGroup.length;
  }
  return out.sort((a, b) => a.peerGroup.localeCompare(b.peerGroup) || (a.rank ?? 999) - (b.rank ?? 999));
}
