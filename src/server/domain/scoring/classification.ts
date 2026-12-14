import type { Classification } from "@/lib/labels";

export interface ClassificationThresholds {
  excellent: number;
  good: number;
  pass: number;
}

/** BR-04: xếp loại theo ngưỡng tham số (mặc định 90/75/60), biên dưới tính vào loại cao hơn. */
export function classify(score: number, t: ClassificationThresholds): Classification {
  if (score >= t.excellent) return "excellent";
  if (score >= t.good) return "good";
  if (score >= t.pass) return "pass";
  return "needs_improvement";
}
