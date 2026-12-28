"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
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
import { withObjectParticle } from "@/lib/korean-particle";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { cn } from "@/lib/utils";
import { useMarkUnsaved } from "./unsaved-mark";

type Values = Omit<DiggingName, "id" | "createdAt" | "updatedAt">;
type Editor = {
  key: number;
  /** 폼을 연 탭. 종류를 바꿔 저장하다 실패해도 이 탭에서 다시 연다. */
  tab: NameKind;
  original?: DiggingName;
  values: Values;
  error?: string;
  collapsed?: boolean;
};
const keys = ["artist", "label"] as const;
const field = "flex min-w-0 flex-col gap-1.5 text-xs text-secondary-foreground";
const keyClass = "min-h-11 bg-muted px-3 text-body text-secondary-foreground aria-pressed:bg-foreground aria-pressed:text-background hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const actionClass = "min-h-11 min-w-11 text-xs text-secondary-foreground hover:bg-plate-key focus-visible:outline-2 focus-visible:outline-ring";

function NameForm({ editor, onCancel, onSave }: {
  editor: Editor;
  onCancel: () => void;
  onSave: (values: Values, raw: Values) => void;
}) {
  const id = useId();
  const initial = editor.values;
  const name = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState(initial.kind);
  const [error, setError] = useState(editor.error ?? "");
  const [touched, setTouched] = useState(false);
  useMarkUnsaved(touched || Boolean(editor.error));
  useEffect(() => { name.current?.focus(); }, []);
  return (
    <form
      data-new={editor.original ? undefined : ""}
      className="my-3 flex min-w-0 flex-col gap-3.5 bg-panel p-4"
      aria-label={`${NAME_KIND[editor.tab]} ${editor.original ? "수정" : "추가"}`}
      onInput={() => setTouched(true)}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          onCancel();
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const raw = {
          kind: selected, name: String(data.get("name")), url: String(data.get("url")),
          note: String(data.get("note")), dugOn: String(data.get("dugOn")),
        };
        const parsed = parseDiggingName(raw);
        if (!parsed.ok) return setError(parsed.error);
        onSave(parsed.value, raw);
      }}
    >
      {editor.original ? (
        <div role="group" aria-labelledby={id} className={field}>
          <span id={id}>종류</span>
          <div className="grid grid-cols-2 gap-0.5">
            {keys.map((key) => (
              <button key={key} type="button" className={keyClass} aria-pressed={selected === key} onClick={() => { setSelected(key); setTouched(true); }}>
                {NAME_KIND[key]}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className={field}>
        <label htmlFor={id + "-name"}>이름</label>
        <Input ref={name} id={id + "-name"} name="name" required maxLength={DIGGING_NAME_MAX_LENGTH} defaultValue={initial.name} />
      </div>
      <div className={field}>
        <label htmlFor={id + "-url"}>링크 (선택)</label>
        <Input id={id + "-url"} name="url" type="url" maxLength={DIGGING_LINK_MAX_LENGTH} defaultValue={initial.url ?? ""}
          placeholder="SoundCloud, Beatport, Bandcamp 등" />
      </div>
      <div className={field}>
        <label htmlFor={id + "-note"}>메모 (선택)</label>
        <Textarea id={id + "-note"} name="note" rows={2} className="min-h-18" maxLength={DIGGING_PLAYLIST_NOTE_MAX_LENGTH}
          defaultValue={initial.note ?? ""} placeholder="어떤 점이 좋은지, 어떤 곡부터 들었는지" />
      </div>
      <div className={field}>
        <label htmlFor={id + "-date"}>디깅한 날</label>
        <Input id={id + "-date"} name="dugOn" type="date" required min="2000-01-01" max={toKstDateInputValue()}
          defaultValue={initial.dugOn} />
      </div>
      {error ? <p role="alert" className="text-ui text-destructive">{error}</p> : null}
      <div className="flex justify-end gap-1.5">
        <Button type="button" className="min-h-11 min-w-11" variant="ghost" onClick={onCancel}>취소</Button>
        <Button type="submit" className="min-h-11 min-w-11">{editor.original ? "저장" : "추가"}</Button>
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

/** 아티스트·레이블 두 탭이 함께 쓰는 목록과 저장 상태. 종류를 바꿔 저장하면 다른 탭에도 바로 보인다. */
export function useDiggingNames(studentId: string | undefined, initialNames: DiggingName[]) {
  const sequence = useRef(0);
  const [items, setItems] = useState(initialNames);
  const [editors, setEditors] = useState<Editor[]>([]);
  const [previousNames, setPreviousNames] = useState(initialNames);
  const [pending, setPending] = useState<string[]>([]);
  const [error, setError] = useState<{ tab: NameKind; message: string } | null>(null);
  const [moved, setMoved] = useState<{ tab: NameKind; message: string } | null>(null);
  const [deleted, setDeleted] = useState<{ toast: UndoToastMessage; item: DiggingName } | null>(null);
  useBusyNavigationGuard(pending.length > 0);
  // refresh로 온 목록은 진행 중인 행이 모두 확정된 뒤 반영한다. 폼과 수정 토큰은 열 때의 값을 유지한다.
  if (initialNames !== previousNames && pending.length === 0) {
    setPreviousNames(initialNames);
    setItems(initialNames);
  }

  function reopen(editor: Editor) {
    setEditors((current) => current.map((entry) => entry.key === editor.key ? { ...entry, collapsed: false } : entry));
  }

  function start(tab: NameKind, original?: DiggingName) {
    setMoved(null);
    const failed = original && editors.find((entry) => entry.original?.id === original.id);
    if (failed) return reopen(failed);
    const values: Values = original ?? { kind: tab, name: "", url: null, note: null, dugOn: toKstDateInputValue() };
    setEditors((current) => [...current, { key: ++sequence.current, tab, original, values }]);
    setError(null);
  }

  function close(editor: Editor) {
    setEditors((current) => current.filter((entry) => entry.key !== editor.key));
  }

  // 각 요청은 해당 행만 교체한다. 먼저 끝난 다른 요청의 결과나 새로 쓰는 폼을 롤백하지 않는다.
  async function change(tab: NameKind, before: DiggingName | undefined, after: DiggingName | undefined, send: () => Promise<NameResult>, submitted?: Editor) {
    const rowId = before?.id ?? after?.id;
    if (!rowId) return;
    const rollback = (message: string) => {
      setItems((current) => replaceRow(current, rowId, before));
      if (!submitted) return setError({ tab, message });
      const key = ++sequence.current;
      setEditors((current) => [...current, {
        ...submitted, key, error: message, collapsed: current.some((entry) => entry.tab === tab && !entry.collapsed),
      }]);
    };
    setError(null);
    setMoved(null);
    setPending((current) => [...current, rowId]);
    setItems((current) => replaceRow(current, rowId, after));
    try {
      const result = await send();
      if (!result.ok) {
        rollback(result.error);
      } else if (after) {
        setItems((current) => replaceRow(current, rowId, result.item));
        // 고치면서 종류를 바꾼 항목은 어느 탭으로 갔는지 알린다.
        if (submitted?.original && result.item.kind !== tab) {
          const particle = withObjectParticle(result.item.name).slice(result.item.name.length);
          setMoved({ tab, message: `‘${result.item.name}’${particle} ${NAME_KIND[result.item.kind]} 탭으로 옮겼습니다.` });
        }
      } else {
        setDeleted({ item: result.item, toast: { key: rowId, message: `${NAME_KIND[result.item.kind]} ‘${result.item.name}’ 삭제 완료`, undoLabel: "되돌리기" } });
      }
    } catch {
      rollback("변경 내용을 저장하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setPending((current) => current.filter((key) => key !== rowId));
    }
  }

  function save(editor: Editor, values: Values, raw: Values) {
    if (!studentId) return;
    const item = editor.original;
    close(editor);
    const now = new Date();
    const next = { ...(item ?? { id: `pending:${editor.key}`, createdAt: now, updatedAt: now }), ...values };
    // 서버 목록이 바뀌어도 충돌 비교는 편집을 시작한 버전으로, 실패 복구는 최신 목록으로 한다.
    const before = item && items.find((row) => row.id === item.id);
    void change(editor.tab, before, next, () => item
      ? updateDiggingName(studentId, item.id, { ...values, expectedUpdatedAt: item.updatedAt.getTime() })
      : createDiggingName(studentId, values), { ...editor, values: raw });
  }

  function remove(item: DiggingName) {
    if (!studentId) return;
    void change(item.kind, item, undefined, () => deleteDiggingName(studentId, item.id, item.updatedAt.getTime()));
  }

  function restore() {
    if (!studentId || !deleted) return;
    setDeleted(null);
    void change(deleted.item.kind, undefined, deleted.item, () => restoreDiggingName(studentId, deleted.item));
  }

  return {
    readonly: !studentId, items, editors, pending, error, moved, deleted,
    start, reopen, close, save, remove, restore, dismissDeleted: () => setDeleted(null),
  };
}

export function NameSection({ kind, names, topBar }: {
  kind: NameKind;
  names: ReturnType<typeof useDiggingNames>;
  /** 이 탭이 보이는 학생 화면에서만 준다. */
  topBar?: { back?: { href: string; label: string } };
}) {
  const id = useId();
  const add = useRef<HTMLButtonElement>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  const { readonly, items, pending, deleted } = names;
  const label = NAME_KIND[kind];
  const editors = names.editors.filter((editor) => editor.tab === kind);
  const open = editors.filter((editor) => !editor.collapsed);
  const adding = open.some((editor) => !editor.original);
  const rows = items.filter((item) => item.kind === kind);
  // 다른 곳에서 종류를 바꾸거나 지운 행도 편집 중이면 같은 위치의 폼을 유지한다.
  for (const { original } of open) {
    if (original && !rows.some((item) => item.id === original.id)) rows.push(original);
  }
  useMarkUnsaved(editors.some((editor) => editor.collapsed));
  const toast = deleted?.item.kind === kind ? deleted.toast : null;
  useEffect(() => {
    if (toast && document.activeElement === document.body) undo.current?.focus();
  }, [toast]);

  // 위쪽 막대 +: 이미 쓰는 추가 폼이 있으면 그 이름 칸으로 간다.
  const openAdd = () => {
    if (adding) section.current?.querySelector<HTMLInputElement>('form[data-new] input[name="name"]')?.focus();
    else names.start(kind);
  };

  function close(editor: Editor) {
    names.close(editor);
    const item = editor.original;
    requestAnimationFrame(() => {
      // 빠른 실패로 다시 열린 폼이나 다음 입력에서 초점을 가져오지 않는다.
      if (document.activeElement !== document.body) return;
      (item ? document.getElementById(id + item.id) ?? document.getElementById(id + "-row-" + item.id) ?? add.current : add.current)?.focus();
    });
  }

  function save(editor: Editor, values: Values, raw: Values) {
    names.save(editor, values, raw);
    const item = editor.original;
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      (item ? document.getElementById(id + item.id) ?? document.getElementById(id + "-row-" + item.id) ?? add.current : add.current)?.focus();
    });
  }

  function form(editor: Editor) {
    return <NameForm key={editor.key} editor={editor} onCancel={() => close(editor)} onSave={(values, raw) => save(editor, values, raw)} />;
  }

  return (
    <section ref={section} aria-labelledby={id} className="flex min-w-0 scroll-mt-16 flex-col">
      {topBar ? (
        <MobileTopBar title="디깅" back={topBar.back} actions={(
          <button type="button" aria-label={`${label} 추가`} onClick={openAdd}
            className="flex size-11 shrink-0 items-center justify-center rounded-touch text-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Plus className="size-5" strokeWidth={1.6} aria-hidden="true" />
          </button>
        )} />
      ) : null}
      <SectionHeader title={label} titleId={id} count={items.filter((item) => item.kind === kind).length} action={!readonly && !adding ? (
        <button ref={add} type="button" className={cn(actionClass, topBar && "max-md:hidden")} onClick={() => names.start(kind)}>+ {label} 추가</button>
      ) : null} />
      {names.moved?.tab === kind ? <p role="status" className="px-3.5 py-2 text-ui text-secondary-foreground">{names.moved.message}</p> : null}
      {open.filter((editor) => !editor.original).map(form)}
      {editors.filter((editor) => editor.collapsed).map((editor) => {
        const name = editor.values.name.trim();
        return (
          <div key={editor.key} className="flex items-center gap-2 px-3.5 text-ui">
            <p role="alert" className="min-w-0 flex-1 text-destructive [overflow-wrap:anywhere]">
              ‘{name}’{withObjectParticle(name).slice(name.length)} 저장하지 못했습니다.
            </p>
            <button type="button" className={actionClass + " shrink-0"} onClick={() => names.reopen(editor)}>다시 열기</button>
          </div>
        );
      })}
      {names.error?.tab === kind ? <p role="alert" className="px-3.5 py-2 text-ui text-destructive">{names.error.message}</p> : null}
      {!rows.length && !adding ? (
        <p className="bg-panel px-3.5 py-8 text-ui text-muted-foreground">
          아직 등록한 {label}{kind === "artist" ? "가" : "이"} 없습니다.
        </p>
      ) : null}
      <ul className="rows-alt">
        {rows.map((item) => {
          const editing = open.find((editor) => editor.original?.id === item.id);
          return (
            <li key={item.id} id={id + "-row-" + item.id} tabIndex={-1} className="focus-visible:outline-2 focus-visible:outline-ring">
              {editing ? form(editing) : (
                <div className="flex items-start gap-3 px-3.5 py-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-1 text-body [overflow-wrap:anywhere]">
                    <span className="text-xs text-secondary-foreground">{Number(item.dugOn.slice(5, 7))}월 {Number(item.dugOn.slice(8))}일</span>
                    {item.url ? (
                      <a href={item.url} target="_blank" rel="noopener noreferrer" className="inline-block min-h-11 max-w-full self-start content-center font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring md:fine-hover:min-h-0">
                        {item.name} <span aria-hidden="true">↗</span><span className="sr-only">(새 창에서 열기)</span>
                      </a>
                    ) : <span className="font-medium">{item.name}</span>}
                    {item.note ? <p className="whitespace-pre-wrap text-ui text-secondary-foreground">{item.note}</p> : null}
                  </div>
                  {!readonly ? (
                    <div className="-my-2 flex shrink-0 items-center">
                      {pending.includes(item.id) ? <span role="status" className="py-2 text-xs text-secondary-foreground">저장 중</span> : (
                        <>
                          <button type="button" id={id + item.id} className={actionClass} aria-label={item.name + " 수정"} onClick={() => names.start(kind, item)}>수정</button>
                          <button type="button" className={actionClass} aria-label={item.name + " 삭제"}
                            onClick={() => names.remove(item)}>삭제</button>
                        </>
                      )}
                    </div>
                  ) : null}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!readonly ? <UndoToast ref={undo} toast={toast} onDismiss={names.dismissDeleted} onUndo={() => {
        names.restore();
        requestAnimationFrame(() => add.current?.focus());
      }} /> : null}
    </section>
  );
}
