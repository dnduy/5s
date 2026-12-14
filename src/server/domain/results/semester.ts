// So sánh theo học kỳ (P08 mục 6). Năm học Việt Nam: HK1 tháng 8 đến tháng 1, HK2 tháng 2 đến tháng 7.
export type SemesterPhase = "early" | "mid" | "late";

export interface SemesterKey {
  /** Năm bắt đầu năm học, ví dụ 2026 cho năm học 2026-2027. */
  year: number;
  term: 1 | 2;
}

export function semesterOf(dateISO: string): SemesterKey {
  const y = Number(dateISO.slice(0, 4));
  const m = Number(dateISO.slice(5, 7));
  if (m >= 8) return { year: y, term: 1 };
  if (m === 1) return { year: y - 1, term: 1 };
  return { year: y - 1, term: 2 };
}

export function previousSemester(k: SemesterKey): SemesterKey {
  return k.term === 2 ? { year: k.year, term: 1 } : { year: k.year - 1, term: 2 };
}

export function sameSemester(a: SemesterKey, b: SemesterKey) {
  return a.year === b.year && a.term === b.term;
}

export function semesterLabel(k: SemesterKey) {
  return `HK${k.term} ${k.year}-${k.year + 1}`;
}

/** Giai đoạn theo tháng trong học kỳ (dùng khi chu kỳ chưa ghi semester_phase). */
export function phaseOf(dateISO: string): SemesterPhase {
  const m = Number(dateISO.slice(5, 7));
  const pos = m >= 8 ? m - 8 : m === 1 ? 5 : m - 2; // 0..5 trong học kỳ
  return pos <= 1 ? "early" : pos <= 3 ? "mid" : "late";
}

export interface CycleRef {
  id: string;
  startsOn: string;
  semesterPhase: SemesterPhase | null;
}

/**
 * Kỳ so sánh cho một kỳ đã đóng: kỳ liền trước (bất kỳ học kỳ nào), kỳ cuối của học kỳ trước,
 * và kỳ cùng giai đoạn của học kỳ trước. `closed` là danh sách các kỳ đã đóng cùng loại kỳ.
 */
export function comparisonCycles<T extends CycleRef>(current: T, closed: readonly T[]) {
  const sorted = [...closed].filter((c) => c.id !== current.id && c.startsOn < current.startsOn).sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  const prevSem = previousSemester(semesterOf(current.startsOn));
  const inPrevSem = sorted.filter((c) => sameSemester(semesterOf(c.startsOn), prevSem));
  const phase = current.semesterPhase ?? phaseOf(current.startsOn);
  return {
    previous: sorted[0] ?? null,
    previousSemester: inPrevSem[0] ?? null,
    samePhasePreviousSemester: inPrevSem.find((c) => (c.semesterPhase ?? phaseOf(c.startsOn)) === phase) ?? null,
    previousSemesterKey: prevSem,
  };
}
