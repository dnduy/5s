"use client";
import { useState } from "react";
import { fiveSColors, fiveSLabels, type FiveS } from "@/lib/labels";

export interface PreviewItem {
  id: string;
  code: string;
  group: FiveS;
  content: string;
  evidenceNote: string | null;
  weight: number;
  comparesPrevious: boolean;
  samplePassId: string | null;
  sampleFailId: string | null;
}

/** Xem trước checklist đúng như người chấm thấy trên điện thoại. Không lưu điểm. */
export function ChecklistPreview({ title, items }: { title: string; items: PreviewItem[] }) {
  const [sel, setSel] = useState<Record<string, number | "na">>({});
  const done = Object.keys(sel).length;
  return (
    <div className="phone-frame">
      <p className="small muted">Xem trước · không lưu điểm</p>
      <h3 style={{ margin: "4px 0 10px" }}>{title}</h3>
      <p className="small muted" style={{ marginBottom: 10 }}>
        Đã chấm {done}/{items.length} tiêu chí
      </p>
      {items.map((c) => {
        const v = sel[c.id];
        return (
          <div className="crit" key={c.id}>
            <div className="crit-top">
              <span className="crit-code" style={{ background: fiveSColors[c.group] }}>
                {c.code}
              </span>
              <div>
                <b>{c.content}</b>
                <p>
                  {fiveSLabels[c.group]}
                  {c.evidenceNote ? ` · ${c.evidenceNote}` : ""}
                </p>
                {c.comparesPrevious && <p>Kỳ đầu tiên hệ thống tự để Không áp dụng.</p>}
              </div>
              <span className="w">×{c.weight.toLocaleString("vi-VN")}</span>
            </div>
            {(c.samplePassId || c.sampleFailId) && (
              <div className="ba-grid" style={{ marginTop: 8 }}>
                {c.samplePassId && (
                  <figure>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/media/${c.samplePassId}?size=thumb`} alt={`Ảnh mẫu đạt ${c.code}`} />
                    <figcaption>Mẫu đạt</figcaption>
                  </figure>
                )}
                {c.sampleFailId && (
                  <figure>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/media/${c.sampleFailId}?size=thumb`} alt={`Ảnh mẫu không đạt ${c.code}`} />
                    <figcaption>Mẫu không đạt</figcaption>
                  </figure>
                )}
              </div>
            )}
            <div className="score-btns">
              <span className="cap">Chấm điểm:</span>
              {[1, 2, 3, 4].map((n) => (
                <button
                  type="button"
                  key={n}
                  className={`sb${v === n ? ` sel-${n}` : ""}`}
                  aria-label={`Chấm ${n} điểm`}
                  aria-pressed={v === n}
                  onClick={() => setSel({ ...sel, [c.id]: n })}
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                className={`sb sb-na${v === "na" ? " sel-na" : ""}`}
                aria-pressed={v === "na"}
                onClick={() => setSel({ ...sel, [c.id]: "na" })}
              >
                Không áp dụng
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
