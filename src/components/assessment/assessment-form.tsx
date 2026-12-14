"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/errors";
import {
  FIVE_S,
  classificationLabels,
  fiveSColors,
  fiveSLabels,
  scoreLabels,
  type Classification,
  type FiveS,
} from "@/lib/labels";
import { itemIssues, photoRequired } from "@/server/domain/assessment/item-rules";
import { classify, type ClassificationThresholds } from "@/server/domain/scoring/classification";
import { calculateScore, type ItemValue } from "@/server/domain/scoring/score-calculator";
import { compressImage } from "./compress-image";

export interface FormItem {
  id: string;
  code: string;
  group: FiveS;
  content: string;
  evidenceNote: string | null;
  weight: number;
  maxScore: number;
  severity: "safety" | "housekeeping" | "procurement";
  defaultSeverity: "safety" | "housekeeping" | "procurement";
  naAuto: boolean;
  samplePassId: string | null;
  sampleFailId: string | null;
  score: number | null;
  isNotApplicable: boolean;
  note: string | null;
  rootCause: string | null;
  proposedAction: string | null;
  photoIds: string[];
  /** Phiếu kiểm tra đã công bố: điểm tự đánh giá cùng kỳ và cờ chênh lệch lớn (BR-14). */
  compare?: { selfScore: number | null; selfNa: boolean; largeGap: boolean };
}

type Severity = "safety" | "housekeeping" | "procurement";
type Patch = {
  score?: ItemValue | null;
  na?: boolean;
  note?: string | null;
  rootCause?: string | null;
  proposedAction?: string | null;
  severity?: Severity | null;
};

/** Các thao tác server mà phiếu dùng; truyền từ trang để dùng lại cho phiếu kiểm tra (P05). */
export interface AssessmentActions {
  saveItem: (itemId: string, input: Patch) => Promise<ActionResult<{ projected: number | null }>>;
  uploadPhoto: (itemId: string, fd: FormData) => Promise<ActionResult<{ mediaId: string }>>;
  removePhoto: (itemId: string, mediaId: string) => Promise<ActionResult<null>>;
  saveConclusion?: (input: { strengths: string; improvements: string }) => Promise<ActionResult<null>>;
}

export interface FinishButton {
  label: string;
  confirm?: string;
  primary?: boolean;
  run: () => Promise<ActionResult<unknown>>;
  /** Nút này cần phiếu không còn lỗi (đủ tiêu chí, ảnh, nguyên nhân). */
  needsComplete?: boolean;
}

const DEBOUNCE_MS = 800;
const pillOf: Record<Classification, string> = {
  excellent: "pill-xs",
  good: "pill-tot",
  pass: "pill-dat",
  needs_improvement: "pill-kem",
};
const fmt = (n: number) => n.toLocaleString("vi-VN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function AssessmentForm(props: {
  storageKey: string;
  title: string;
  subtitle: string;
  items: FormItem[];
  thresholds: ClassificationThresholds;
  evidenceMax: number;
  editable: boolean;
  conclusion: { strengths: string; improvements: string };
  actions: AssessmentActions;
  finish?: FinishButton[];
  /** Ảnh có alt tự sinh: "Ảnh minh chứng S11 - {photoAltPrefix}" (docs/06 mục 6). */
  photoAltPrefix: string;
  autoNaNote?: string;
  /** "inspection": ô Nhận xét bắt buộc khi điểm ≤ ngưỡng minh chứng (P05). */
  mode?: "self" | "inspection";
}) {
  const { editable, actions, storageKey } = props;
  const router = useRouter();
  const [items, setItems] = useState<FormItem[]>(props.items);
  const [tab, setTab] = useState<FiveS>(() => props.items[0]?.group ?? "S1");
  const [sync, setSync] = useState<"saved" | "saving" | "offline" | "error">("saved");
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [finishMsg, setFinishMsg] = useState<{ ok: boolean; text: string; issues?: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const [conclusion, setConclusion] = useState(props.conclusion);
  const pending = useRef<Map<string, Patch>>(new Map());
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Đồng bộ lại khi trang được refresh từ server (cập nhật state trong lúc render, không qua effect).
  const [serverItems, setServerItems] = useState(props.items);
  if (serverItems !== props.items) {
    setServerItems(props.items);
    setItems(props.items);
  }

  const persist = useCallback(() => {
    try {
      if (pending.current.size === 0) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify([...pending.current.entries()]));
    } catch {
      /* bộ nhớ trình duyệt đầy hoặc bị chặn: vẫn giữ trong RAM */
    }
  }, [storageKey]);

  const flushOne = useCallback(
    async (itemId: string) => {
      const patch = pending.current.get(itemId);
      if (!patch) return true;
      pending.current.delete(itemId);
      persist();
      setSync("saving");
      try {
        const r = await actions.saveItem(itemId, patch);
        if (!r.ok) {
          setErrMsg(r.error);
          setSync("error");
          return false;
        }
        setErrMsg(null);
        if (pending.current.size === 0) setSync("saved");
        return true;
      } catch {
        // Mất mạng: gộp lại patch chưa gửi, chờ có mạng gửi lại.
        pending.current.set(itemId, { ...patch, ...(pending.current.get(itemId) ?? {}) });
        persist();
        setSync("offline");
        return false;
      }
    },
    [actions, persist],
  );

  const flushAll = useCallback(async () => {
    for (const t of timers.current.values()) clearTimeout(t);
    timers.current.clear();
    let ok = true;
    for (const id of [...pending.current.keys()]) ok = (await flushOne(id)) && ok;
    return ok;
  }, [flushOne]);

  // Khôi phục dữ liệu chưa đồng bộ từ lần trước, gửi lại khi có mạng.
  useEffect(() => {
    if (!editable) return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const entries = JSON.parse(raw) as [string, Patch][];
        for (const [id, p] of entries) pending.current.set(id, p);
        setItems((cur) =>
          cur.map((it) => {
            const p = pending.current.get(it.id);
            return p ? applyPatch(it, p) : it;
          }),
        );
        setSync("offline");
        void flushAll();
      }
    } catch {
      localStorage.removeItem(storageKey);
    }
    const online = () => void flushAll();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [editable, storageKey, flushAll]);

  const queue = (itemId: string, patch: Patch, immediate = false) => {
    setItems((cur) => cur.map((it) => (it.id === itemId ? applyPatch(it, patch) : it)));
    pending.current.set(itemId, { ...(pending.current.get(itemId) ?? {}), ...patch });
    persist();
    setSync("saving");
    const t = timers.current.get(itemId);
    if (t) clearTimeout(t);
    timers.current.set(
      itemId,
      setTimeout(
        () => {
          timers.current.delete(itemId);
          void flushOne(itemId);
        },
        immediate ? 0 : DEBOUNCE_MS,
      ),
    );
  };

  const scoreItems = useMemo(
    () =>
      items.map((i) => ({
        score: (i.score as ItemValue | null) ?? null,
        isNotApplicable: i.isNotApplicable,
        weight: i.weight,
        maxScore: i.maxScore,
        group: i.group,
      })),
    [items],
  );
  const projected = calculateScore(scoreItems); // BR-06: cùng hàm với server
  const done = items.filter((i) => i.isNotApplicable || i.score !== null).length;
  const inspection = props.mode === "inspection";
  const issues = itemIssues(
    items.map((i) => ({ ...i, photoCount: i.photoIds.length })),
    props.evidenceMax,
    inspection ? { commentMaxScore: props.evidenceMax } : {},
  );
  const cls = projected === null ? null : classify(projected, props.thresholds);
  const groups = FIVE_S.filter((g) => items.some((i) => i.group === g));

  const jumpTo = (itemId: string) => {
    const it = items.find((i) => i.id === itemId);
    if (it) setTab(it.group);
    setTimeout(() => document.getElementById(`item-${itemId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  };

  const onPhoto = async (itemId: string, file: File | undefined) => {
    if (!file) return;
    setUploading((u) => ({ ...u, [itemId]: true }));
    try {
      const blob = await compressImage(file);
      const fd = new FormData();
      fd.set("file", blob, "anh.jpg");
      const r = await actions.uploadPhoto(itemId, fd);
      if (!r.ok) setErrMsg(r.error);
      else {
        setErrMsg(null);
        setItems((cur) => cur.map((it) => (it.id === itemId ? { ...it, photoIds: [...it.photoIds, r.data.mediaId] } : it)));
      }
    } catch {
      setErrMsg("Không tải được ảnh. Kiểm tra kết nối mạng rồi thử lại.");
    } finally {
      setUploading((u) => ({ ...u, [itemId]: false }));
    }
  };

  const onRemovePhoto = async (itemId: string, mediaId: string) => {
    if (!window.confirm("Xóa ảnh này?")) return;
    const r = await actions.removePhoto(itemId, mediaId);
    if (!r.ok) setErrMsg(r.error);
    else setItems((cur) => cur.map((it) => (it.id === itemId ? { ...it, photoIds: it.photoIds.filter((p) => p !== mediaId) } : it)));
  };

  const onFinish = async (b: FinishButton) => {
    if (b.needsComplete && issues.length) {
      setFinishMsg({ ok: false, text: `Phiếu còn ${issues.length} lỗi, bấm vào từng lỗi để sửa.` });
      return;
    }
    if (b.confirm && !window.confirm(b.confirm)) return;
    setBusy(true);
    try {
      const synced = await flushAll();
      if (!synced) {
        setFinishMsg({ ok: false, text: "Còn dữ liệu chưa đồng bộ. Kiểm tra kết nối rồi thử lại." });
        return;
      }
      if (actions.saveConclusion) await actions.saveConclusion(conclusion);
      const r = await b.run();
      if (!r.ok) setFinishMsg({ ok: false, text: r.error, issues: r.issues });
      else {
        setFinishMsg({ ok: true, text: "Đã thực hiện." });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const syncText = { saved: "Đã lưu", saving: "Đang lưu...", offline: "Chưa đồng bộ", error: "Lỗi khi lưu" }[sync];

  return (
    <div className="sa">
      <div className="sa-sticky">
        <div className="sa-head">
          <div style={{ minWidth: 0 }}>
            <b className="sa-title">{props.title}</b>
            <span className="small muted">{props.subtitle}</span>
          </div>
          <div className="sa-score">
            <span className="small muted">{editable ? "Điểm dự kiến" : "Điểm"}</span>
            <b>{projected === null ? "—" : fmt(projected)}</b>
            {cls && <span className={`pill ${pillOf[cls]}`}>{classificationLabels[cls]}</span>}
          </div>
        </div>
        <div className="progress" style={{ height: 6, marginTop: 8 }} aria-hidden>
          <i style={{ width: `${projected ?? 0}%`, background: "var(--primary)" }} />
        </div>
        <div className="area-tabs sa-tabs" role="tablist" aria-label="Nhóm 5S">
          {groups.map((g) => {
            const gi = items.filter((i) => i.group === g);
            const gd = gi.filter((i) => i.isNotApplicable || i.score !== null).length;
            return (
              <button
                key={g}
                type="button"
                role="tab"
                aria-selected={tab === g}
                className={`area-tab${tab === g ? " active" : ""}`}
                onClick={() => setTab(g)}
              >
                {g} <span className="small">{gd}/{gi.length}</span>
              </button>
            );
          })}
          <span className="sa-progress small">
            {done}/{items.length} {done === items.length ? "✔" : ""}
            {editable && <em className={`sa-sync sa-sync-${sync}`}> · {syncText}</em>}
          </span>
        </div>
      </div>

      {errMsg && (
        <div className="msg msg-err" role="alert">
          {errMsg}
        </div>
      )}

      <p className="small muted" style={{ margin: "6px 0 10px" }}>
        {fiveSLabels[tab]}. Thang điểm: 4 Xuất sắc · 3 Tốt · 2 Đạt · 1 Chưa đạt · Không áp dụng (loại khỏi cả tử số và mẫu số).
      </p>

      {items
        .filter((i) => i.group === tab)
        .map((it) => {
          const needPhoto = photoRequired(it.score, props.evidenceMax);
          const locked = !editable || it.naAuto;
          return (
            <div className="crit" key={it.id} id={`item-${it.id}`}>
              <div className="crit-top">
                <span className="crit-code" style={{ background: fiveSColors[it.group] }}>
                  {it.code}
                </span>
                <div style={{ minWidth: 0 }}>
                  <b>{it.content}</b>
                  {it.severity === "safety" && <span className="tag-safety">An toàn</span>}
                  {it.evidenceNote && <p>{it.evidenceNote}</p>}
                  {(it.samplePassId || it.sampleFailId) && (
                    <details className="small">
                      <summary>Xem ảnh mẫu đạt / không đạt</summary>
                      <div className="ba-grid" style={{ marginTop: 6 }}>
                        {it.samplePassId && (
                          <figure>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`/api/media/${it.samplePassId}?size=thumb`} alt={`Ảnh mẫu đạt ${it.code}`} loading="lazy" />
                            <figcaption>Mẫu đạt</figcaption>
                          </figure>
                        )}
                        {it.sampleFailId && (
                          <figure>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`/api/media/${it.sampleFailId}?size=thumb`} alt={`Ảnh mẫu không đạt ${it.code}`} loading="lazy" />
                            <figcaption>Mẫu không đạt</figcaption>
                          </figure>
                        )}
                      </div>
                    </details>
                  )}
                </div>
                <span className="w">×{it.weight.toLocaleString("vi-VN")}</span>
              </div>

              <div className="score-btns">
                {([1, 2, 3, 4] as const).map((n) => (
                  <button
                    type="button"
                    key={n}
                    className={`sb sb-lg${it.score === n ? ` sel-${n}` : ""}`}
                    aria-label={`Chấm ${n} điểm, ${scoreLabels[n]}`}
                    aria-pressed={it.score === n}
                    disabled={locked}
                    onClick={() => queue(it.id, { score: n }, true)}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  className={`sb sb-lg sb-na${it.isNotApplicable ? " sel-na" : ""}`}
                  aria-pressed={it.isNotApplicable}
                  disabled={locked}
                  onClick={() => queue(it.id, { na: true }, true)}
                >
                  Không áp dụng
                </button>
              </div>
              {it.naAuto && <p className="small muted">{props.autoNaNote ?? "Kỳ đầu - chưa có dữ liệu so sánh"}</p>}

              {it.score === 1 && (
                <div className="sa-required">
                  <label className="field">
                    <span className="lbl">Nguyên nhân *</span>
                    <textarea
                      className="textarea"
                      rows={2}
                      value={it.rootCause ?? ""}
                      disabled={!editable}
                      onChange={(e) => queue(it.id, { rootCause: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="lbl">Đề xuất khắc phục *</span>
                    <textarea
                      className="textarea"
                      rows={2}
                      value={it.proposedAction ?? ""}
                      disabled={!editable}
                      onChange={(e) => queue(it.id, { proposedAction: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="lbl">Mức độ khắc phục</span>
                    <select
                      className="input"
                      value={it.severity}
                      disabled={!editable}
                      onChange={(e) => {
                        const v = e.target.value as Severity;
                        queue(it.id, { severity: v === it.defaultSeverity ? null : v }, true);
                      }}
                    >
                      <option value="safety">An toàn (hạn ngắn, cảnh báo ngay)</option>
                      <option value="housekeeping">Sắp xếp, vệ sinh</option>
                      <option value="procurement">Cần mua sắm, sửa chữa (chờ duyệt hạn)</option>
                    </select>
                  </label>
                </div>
              )}

              {(it.photoIds.length > 0 || editable) && (
                <div className="sa-photos">
                  {it.photoIds.map((m) => (
                    <span className="sa-photo" key={m}>
                      <a href={`/api/media/${m}`} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/api/media/${m}?size=thumb`} alt={`Ảnh minh chứng ${it.code} - ${props.photoAltPrefix}`} loading="lazy" />
                      </a>
                      {editable && (
                        <button type="button" aria-label="Xóa ảnh" onClick={() => onRemovePhoto(it.id, m)}>
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                  {editable && (
                    <label className={`btn btn-sm${needPhoto && it.photoIds.length === 0 ? " btn-danger" : " btn-ghost"}`}>
                      {uploading[it.id] ? "Đang tải ảnh..." : "Chụp ảnh"}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        hidden
                        disabled={uploading[it.id]}
                        onChange={(e) => {
                          void onPhoto(it.id, e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  )}
                  {needPhoto && it.photoIds.length === 0 && <span className="small err">Cần ít nhất 1 ảnh</span>}
                </div>
              )}

              {it.compare && (
                <p className="small" style={{ marginTop: 6 }}>
                  Tự đánh giá: {it.compare.selfNa ? "Không áp dụng" : (it.compare.selfScore ?? "chưa có")}
                  {it.compare.largeGap && (
                    <span className="pill pill-kem" style={{ marginLeft: 6 }}>
                      Chênh lệch lớn
                    </span>
                  )}
                </p>
              )}

              {editable && inspection && it.score !== null && it.score <= props.evidenceMax ? (
                <label className="field sa-required" style={{ marginTop: 6 }}>
                  <span className="lbl">Nhận xét (bắt buộc với điểm {it.score})</span>
                  <textarea
                    className="textarea"
                    rows={2}
                    value={it.note ?? ""}
                    onChange={(e) => queue(it.id, { note: e.target.value })}
                  />
                </label>
              ) : editable ? (
                <details className="small" open={!!it.note}>
                  <summary>{inspection ? "Nhận xét" : "Ghi chú"}</summary>
                  <textarea
                    className="textarea"
                    rows={2}
                    value={it.note ?? ""}
                    onChange={(e) => queue(it.id, { note: e.target.value })}
                  />
                </details>
              ) : (
                it.note && (
                  <p className="small">
                    {inspection ? "Nhận xét" : "Ghi chú"}: {it.note}
                  </p>
                )
              )}
            </div>
          );
        })}

      <div className="card" style={{ marginTop: 12 }}>
        <h3 style={{ marginBottom: 8 }}>Kết luận</h3>
        <label className="field">
          <span className="lbl">Điểm mạnh</span>
          <textarea
            className="textarea"
            rows={2}
            value={conclusion.strengths}
            disabled={!editable || !actions.saveConclusion}
            onChange={(e) => setConclusion({ ...conclusion, strengths: e.target.value })}
            onBlur={() => actions.saveConclusion && editable && void actions.saveConclusion(conclusion)}
          />
        </label>
        <label className="field">
          <span className="lbl">Điểm cần cải thiện</span>
          <textarea
            className="textarea"
            rows={2}
            value={conclusion.improvements}
            disabled={!editable || !actions.saveConclusion}
            onChange={(e) => setConclusion({ ...conclusion, improvements: e.target.value })}
            onBlur={() => actions.saveConclusion && editable && void actions.saveConclusion(conclusion)}
          />
        </label>
      </div>

      {editable && issues.length > 0 && (
        <div className="card" style={{ marginTop: 12 }}>
          <b className="small">Còn {issues.length} việc trước khi nộp</b>
          <ul className="sa-issues">
            {issues.map((i) => (
              <li key={i.message}>
                <button type="button" className="linklike" onClick={() => jumpTo(i.itemId)}>
                  {i.message}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {finishMsg && (
        <div className={`msg ${finishMsg.ok ? "msg-ok" : "msg-err"}`} role="alert" style={{ marginTop: 10 }}>
          {finishMsg.text}
          {finishMsg.issues && finishMsg.issues.length > 0 && (
            <ul>
              {finishMsg.issues.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {props.finish && props.finish.length > 0 && (
        <div className="sticky-actions">
          {props.finish.map((b) => (
            <button
              key={b.label}
              type="button"
              className={`btn ${b.primary ? "btn-primary" : "btn-ghost"}`}
              style={{ flex: 1 }}
              disabled={busy}
              onClick={() => onFinish(b)}
            >
              {busy ? "Đang xử lý..." : b.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function applyPatch(it: FormItem, p: Patch): FormItem {
  const n = { ...it };
  if (p.na === true) {
    n.isNotApplicable = true;
    n.score = null;
  } else if (p.score !== undefined) {
    n.score = p.score;
    n.isNotApplicable = false;
  }
  if (p.note !== undefined) n.note = p.note;
  if (p.rootCause !== undefined) n.rootCause = p.rootCause;
  if (p.proposedAction !== undefined) n.proposedAction = p.proposedAction;
  if (p.severity !== undefined) n.severity = p.severity ?? n.defaultSeverity;
  return n;
}
