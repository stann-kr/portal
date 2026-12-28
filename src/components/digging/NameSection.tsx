"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SectionHeader } from "@/components/ui/section-header";
import { Textarea } from "@/components/ui/textarea";
import { UndoToast, type UndoToastMessage } from "@/components/ui/undo-toast";
import {
  createDiggingName, deleteDiggingName, restoreDiggingName, updateDiggingName,
  type DiggingName, type NameResult,
} from "@/lib/actions/digging-names";
import { toKstDateInputValue } from "@/lib/date-input";
import { DIGGING_LINK_MAX_LENGTH, DIGGING_PLAYLIST_NOTE_MAX_LENGTH } from "@/lib/digging-contract";
import { DIGGING_NAME_MAX_LENGTH, NAME_KIND, parseDiggingName, type NameKind } from "@/lib/digging-names";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";

type Filter = "all" | NameKind;
type Values = Omit<DiggingName, "id" | "createdAt" | "updatedAt">;
const keys = ["artist", "label"] as const;
const field = "flex min-w-0 flex-col gap-1.5 text-xs text-secondary-foreground";
const keyClass = "min-h-11 bg-muted px-3 text-body text-secondary-foreground aria-pressed:bg-foreground aria-pressed:text-background hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const actionClass = "min-h-11 min-w-11 text-xs text-secondary-foreground hover:bg-plate-key focus-visible:outline-2 focus-visible:outline-ring";

function NameForm({ initial, kind, onCancel, onSave }: {
  initial?: DiggingName;
  kind: NameKind;
  onCancel: () => void;
  onSave: (values: Values) => void;
}) {
  const id = useId();
  const name = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState(initial?.kind ?? kind);
  const [error, setError] = useState("");
  useEffect(() => { name.current?.focus(); }, []);
  return (
    <form
      className="my-3 flex min-w-0 flex-col gap-3.5 bg-panel p-4"
      aria-label={initial ? "아티스트 · 레이블 수정" : "아티스트 · 레이블 추가"}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          onCancel();
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const parsed = parseDiggingName({
          kind: selected, name: String(data.get("name")), url: String(data.get("url")),
          note: String(data.get("note")), dugOn: String(data.get("dugOn")),
        });
        if (!parsed.ok) return setError(parsed.error);
        onSave(parsed.value);
      }}
    >
      <div role="group" aria-labelledby={id} className={field}>
        <span id={id}>종류</span>
        <div className="grid grid-cols-2 gap-0.5">
          {keys.map((key) => (
            <button key={key} type="button" className={keyClass} aria-pressed={selected === key} onClick={() => setSelected(key)}>
              {NAME_KIND[key]}
            </button>
          ))}
        </div>
      </div>
      <div className={field}>
        <label htmlFor={id + "-name"}>이름</label>
        <Input ref={name} id={id + "-name"} name="name" required maxLength={DIGGING_NAME_MAX_LENGTH} defaultValue={initial?.name} />
      </div>
      <div className={field}>
        <label htmlFor={id + "-url"}>링크 (선택)</label>
        <Input id={id + "-url"} name="url" type="url" maxLength={DIGGING_LINK_MAX_LENGTH} defaultValue={initial?.url ?? ""}
          placeholder="SoundCloud, Beatport, Bandcamp 등" />
      </div>
      <div className={field}>
        <label htmlFor={id + "-note"}>메모 (선택)</label>
        <Textarea id={id + "-note"} name="note" rows={2} className="min-h-18" maxLength={DIGGING_PLAYLIST_NOTE_MAX_LENGTH}
          defaultValue={initial?.note ?? ""} placeholder="어떤 점이 좋은지, 어떤 곡부터 들었는지" />
      </div>
      <div className={field}>
        <label htmlFor={id + "-date"}>디깅한 날</label>
        <Input id={id + "-date"} name="dugOn" type="date" required min="2000-01-01" max={toKstDateInputValue()}
          defaultValue={initial?.dugOn ?? toKstDateInputValue()} />
      </div>
      {error ? <p role="alert" className="text-ui text-destructive">{error}</p> : null}
      <div className="flex justify-end gap-1.5">
        <Button type="button" className="min-h-11 min-w-11" variant="ghost" onClick={onCancel}>취소</Button>
        <Button type="submit" className="min-h-11 min-w-11">{initial ? "저장" : "추가"}</Button>
      </div>
    </form>
  );
}

function replaceRow(items: DiggingName[], id: string, next?: DiggingName) {
  const rest = items.filter((item) => item.id !== id && item.id !== next?.id);
  if (!next) return rest;
  return [...rest, next].sort((a, b) => b.dugOn.localeCompare(a.dugOn)
    || b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
}

/** 수강 종료 기록에는 studentId를 주지 않아 읽기만 한다. */
export function NameSection({ studentId, initialNames }: { studentId?: string; initialNames: DiggingName[] }) {
  const id = useId();
  const sequence = useRef(0);
  const add = useRef<HTMLButtonElement>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const [items, setItems] = useState(initialNames);
  const [filter, setFilter] = useState<Filter>("all");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [pending, setPending] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [deleted, setDeleted] = useState<{ toast: UndoToastMessage; item: DiggingName } | null>(null);
  useBusyNavigationGuard(pending.length > 0);
  const visible = filter === "all" ? items : items.filter((item) => item.kind === filter);

  function close(item?: DiggingName) {
    if (item) setEditing(null);
    else setAdding(false);
    requestAnimationFrame(() => (item ? document.getElementById(id + item.id) ?? document.getElementById(id + "-row-" + item.id) ?? add.current : add.current)?.focus());
  }

  // 각 요청은 해당 행만 교체한다. 먼저 끝난 다른 요청의 결과나 새로 쓰는 폼을 롤백하지 않는다.
  async function change(before: DiggingName | undefined, after: DiggingName | undefined, send: () => Promise<NameResult>) {
    const rowId = before?.id ?? after?.id;
    if (!rowId) return;
    setError("");
    setPending((current) => [...current, rowId]);
    setItems((current) => replaceRow(current, rowId, after));
    try {
      const result = await send();
      if (!result.ok) {
        setItems((current) => replaceRow(current, rowId, before));
        setError(result.error);
      } else if (after) {
        setItems((current) => replaceRow(current, rowId, result.item));
      } else {
        setDeleted({ item: result.item, toast: { key: rowId, message: `‘${result.item.name}’ 삭제 완료`, undoLabel: "되돌리기" } });
        if (document.activeElement === document.body) requestAnimationFrame(() => undo.current?.focus());
      }
    } catch {
      setItems((current) => replaceRow(current, rowId, before));
      setError("변경 내용을 저장하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setPending((current) => current.filter((key) => key !== rowId));
    }
  }

  function save(values: Values, item?: DiggingName) {
    if (!studentId) return;
    close(item);
    if (filter !== "all" && filter !== values.kind) setFilter("all");
    const now = new Date();
    const next = { ...(item ?? { id: `pending:${++sequence.current}`, createdAt: now, updatedAt: now }), ...values };
    void change(item, next, () => item
      ? updateDiggingName(studentId, item.id, { ...values, expectedUpdatedAt: item.updatedAt.getTime() })
      : createDiggingName(studentId, values));
  }

  return (
    <section aria-labelledby={id} className="flex min-w-0 scroll-mt-16 flex-col">
      <SectionHeader title="아티스트 · 레이블" titleId={id} count={items.length} action={studentId && !adding ? (
        <button ref={add} type="button" className={actionClass} onClick={() => { setAdding(true); setError(""); }}>+ 추가</button>
      ) : null} />
      {adding ? <NameForm kind={filter === "label" ? "label" : "artist"} onCancel={() => close()} onSave={(values) => save(values)} /> : null}
      {error ? <p role="alert" className="px-3.5 py-2 text-ui text-destructive">{error}</p> : null}
      {items.length > 0 ? (
        <div role="group" aria-label="종류 필터" className="flex flex-wrap gap-0.5 py-2.5">
          {(["all", ...keys] as const).map((key) => (
            <button key={key} type="button" aria-pressed={filter === key} className={keyClass + " md:fine-hover:min-h-9"}
              onClick={() => { setFilter(key); if (key !== filter) setEditing(null); }}>
              {key === "all" ? "전체" : NAME_KIND[key]} {key === "all" ? items.length : items.filter((item) => item.kind === key).length}
            </button>
          ))}
        </div>
      ) : null}
      {!visible.length && !adding ? (
        <p className="bg-panel px-3.5 py-8 text-ui text-muted-foreground">
          {filter === "all" ? "아직 등록한 아티스트·레이블이 없습니다." : `아직 등록한 ${NAME_KIND[filter]}${filter === "artist" ? "가" : "이"} 없습니다.`}
        </p>
      ) : null}
      <ul className="rows-alt">
        {visible.map((item) => (
          <li key={item.id} id={id + "-row-" + item.id} tabIndex={-1} className="focus-visible:outline-2 focus-visible:outline-ring">
            {editing === item.id ? (
              <NameForm initial={item} kind={item.kind} onCancel={() => close(item)} onSave={(values) => save(values, item)} />
            ) : (
              <div className="flex items-start gap-3 px-3.5 py-3">
                <div className="flex min-w-0 flex-1 flex-col gap-1 text-body [overflow-wrap:anywhere]">
                  <span className="text-xs text-secondary-foreground">{Number(item.dugOn.slice(5, 7))}월 {Number(item.dugOn.slice(8))}일 · {NAME_KIND[item.kind]}</span>
                  {item.url ? (
                    <a href={item.url} target="_blank" rel="noopener noreferrer" className="inline-block min-h-11 max-w-full self-start content-center font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring md:fine-hover:min-h-0">
                      {item.name} <span aria-hidden="true">↗</span><span className="sr-only">(새 창에서 열기)</span>
                    </a>
                  ) : <span className="font-medium">{item.name}</span>}
                  {item.note ? <p className="whitespace-pre-wrap text-ui text-secondary-foreground">{item.note}</p> : null}
                </div>
                {studentId ? (
                  <div className="-my-2 flex shrink-0 items-center">
                    {pending.includes(item.id) ? <span role="status" className="py-2 text-xs text-secondary-foreground">저장 중</span> : (
                      <>
                        <button type="button" id={id + item.id} className={actionClass} aria-label={item.name + " 수정"} onClick={() => setEditing(item.id)}>수정</button>
                        <button type="button" className={actionClass} aria-label={item.name + " 삭제"}
                          onClick={() => void change(item, undefined, () => deleteDiggingName(studentId, item.id, item.updatedAt.getTime()))}>삭제</button>
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            )}
          </li>
        ))}
      </ul>
      {studentId ? <UndoToast ref={undo} toast={deleted?.toast ?? null} onDismiss={() => setDeleted(null)} onUndo={() => {
        if (!deleted) return;
        setDeleted(null);
        void change(undefined, deleted.item, () => restoreDiggingName(studentId, deleted.item));
        requestAnimationFrame(() => add.current?.focus());
      }} /> : null}
    </section>
  );
}
