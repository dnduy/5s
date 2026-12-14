// Quy tắc dòng chấm dùng chung server (chặn nộp) và client (liệt kê lỗi, nhảy tới tiêu chí).

export interface ItemRuleInput {
  id: string;
  code: string;
  score: number | null;
  isNotApplicable: boolean;
  rootCause: string | null;
  proposedAction: string | null;
  photoCount: number;
  note?: string | null;
}

export interface ItemRuleOptions {
  /** Phiếu kiểm tra: dòng có điểm ≤ ngưỡng này bắt buộc ghi nhận xét (P05). */
  commentMaxScore?: number;
}

export interface ItemIssue {
  itemId: string;
  code: string;
  message: string;
}

const blank = (s: string | null) => !s || s.trim() === "";

/**
 * Lỗi chặn nộp: chưa chấm (BR-03), điểm 1 thiếu nguyên nhân/đề xuất/ảnh (BR-11),
 * điểm ≤ ngưỡng thiếu ảnh (BR-12, ngưỡng là tham số `evidence_required_max_score`).
 */
export function itemIssues(items: readonly ItemRuleInput[], evidenceMaxScore: number, opts: ItemRuleOptions = {}): ItemIssue[] {
  const out: ItemIssue[] = [];
  for (const it of items) {
    const push = (message: string) => out.push({ itemId: it.id, code: it.code, message: `${it.code}: ${message}` });
    if (it.isNotApplicable) continue;
    if (it.score === null) {
      push("chưa chấm điểm.");
      continue;
    }
    if (it.score === 1) {
      if (blank(it.rootCause)) push("điểm 1 cần ghi nguyên nhân.");
      if (blank(it.proposedAction)) push("điểm 1 cần ghi đề xuất khắc phục.");
    }
    if ((it.score === 1 || it.score <= evidenceMaxScore) && it.photoCount < 1) push(`điểm ${it.score} cần ít nhất 1 ảnh minh chứng.`);
    if (opts.commentMaxScore !== undefined && it.score <= opts.commentMaxScore && blank(it.note ?? null))
      push(`điểm ${it.score} cần ghi nhận xét.`);
  }
  return out;
}

/** Dòng này có bắt buộc ảnh không (để hiện nhắc trên UI). */
export function photoRequired(score: number | null, evidenceMaxScore: number): boolean {
  return score !== null && (score === 1 || score <= evidenceMaxScore);
}
