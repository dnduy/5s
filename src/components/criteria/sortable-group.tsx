"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import type { FiveS } from "@/lib/labels";
import { fiveSColors, severityLabels, type Severity } from "@/lib/labels";
import { reorderCriteriaAction } from "@/server/actions/criteria";

export interface RowItem {
  id: string;
  code: string;
  content: string;
  weight: number;
  maxScore: number;
  severity: Severity;
  comparesPrevious: boolean;
  requiresCrossUnitConfirmation: boolean;
  hasSamples: boolean;
}

/** Danh sách tiêu chí của một nhóm S: kéo thả trên máy tính, nút lên/xuống trên điện thoại. */
export function SortableGroup({
  setId,
  group,
  items,
  editable,
}: {
  setId: string;
  group: FiveS;
  items: RowItem[];
  editable: boolean;
}) {
  const [order, setOrder] = useState(items);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [prevItems, setPrevItems] = useState(items);
  if (items !== prevItems) {
    setPrevItems(items);
    setOrder(items);
  }

  function commit(next: RowItem[]) {
    const prev = order;
    setOrder(next);
    setError(null);
    start(async () => {
      const r = await reorderCriteriaAction(
        setId,
        group,
        next.map((i) => i.id),
      );
      if (!r.ok) {
        setOrder(prev);
        setError(r.error);
      }
    });
  }

  function move(id: string, delta: number) {
    const i = order.findIndex((x) => x.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j]!, next[i]!];
    commit(next);
  }

  function dropOn(targetId: string) {
    if (!dragId || dragId === targetId) return;
    const next = order.filter((x) => x.id !== dragId);
    const idx = next.findIndex((x) => x.id === targetId);
    next.splice(idx, 0, order.find((x) => x.id === dragId)!);
    commit(next);
  }

  if (!order.length) return <p className="muted small">Chưa có tiêu chí trong nhóm này.</p>;
  return (
    <div aria-busy={pending}>
      {error && (
        <div className="msg msg-err" role="alert">
          {error}
        </div>
      )}
      {order.map((c, i) => (
        <div
          key={c.id}
          className={`crit-row${dragId === c.id ? " dragging" : ""}${overId === c.id ? " over" : ""}`}
          draggable={editable}
          onDragStart={() => setDragId(c.id)}
          onDragEnd={() => {
            setDragId(null);
            setOverId(null);
          }}
          onDragOver={(e) => {
            if (!editable) return;
            e.preventDefault();
            setOverId(c.id);
          }}
          onDragLeave={() => setOverId(null)}
          onDrop={(e) => {
            e.preventDefault();
            setOverId(null);
            dropOn(c.id);
          }}
        >
          {editable && (
            <span className="grip" aria-hidden title="Kéo để sắp xếp">
              ⋮⋮
            </span>
          )}
          <span className="crit-code" style={{ background: fiveSColors[group] }}>
            {c.code}
          </span>
          <div className="body">
            <b>{c.content}</b>
            <p>
              Trọng số ×{c.weight.toLocaleString("vi-VN")} · Tối đa {c.maxScore} điểm · {severityLabels[c.severity]}
              {c.comparesPrevious ? " · So với kỳ trước" : ""}
              {c.requiresCrossUnitConfirmation ? " · Cần xác nhận liên đơn vị" : ""}
              {c.hasSamples ? " · Có ảnh mẫu" : ""}
            </p>
          </div>
          <div className="ops">
            {editable && (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => move(c.id, -1)}
                  disabled={i === 0 || pending}
                  aria-label={`Đưa ${c.code} lên trên`}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => move(c.id, 1)}
                  disabled={i === order.length - 1 || pending}
                  aria-label={`Đưa ${c.code} xuống dưới`}
                >
                  ↓
                </button>
              </>
            )}
            <Link className="btn btn-sm" href={`/criteria/${setId}/c/${c.id}`}>
              {editable ? "Sửa" : "Xem"}
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
