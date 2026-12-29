/**
 * @file src/components/digging/PlaylistSection.tsx
 * @description 디깅 보드 위 플레이리스트 목록(Beatport 공유·SoundCloud 세트 링크 카드).
 * - SoundCloud: "재생"으로 페이지 안 SoundCloud 위젯을 연다(한 번에 하나).
 * - Beatport: 외부 요청 없이 링크만 저장하고, 누르면 Beatport를 새 탭으로 연다.
 * - 학생 본인과 Stann(관리자, 학생 상세 디깅 탭): 추가·링크/제목/메모 수정·삭제(취소 우선 확인). 서버가 대상 학생을 다시 확인한다.
 * - 학생 본인 화면은 줄마다 "트랙 가져오기"로 곡을 디깅 보드에 넣는다(`PlaylistTrackImport`, 관리자 보기에는 없다).
 *   붙여 넣은 글이 있으면 칸을 닫거나(닫기·토글·Esc), 다른 줄의 가져오기를 열거나, 그 줄을 고치기 전에 버림 확인을 거친다.
 * - 줄마다 디깅한 날을 보이고 목록은 디깅한 날 최근 순이다. 추가·수정 폼에서 날짜를 고른다(기본 오늘, 캔버스 FlowGaps1123 ③).
 * - 추가·수정 폼은 바뀐 내용이 있으면 Esc·취소에 버림 확인을 두고, 새로고침·탭 닫기는 브라우저 확인으로 막는다.
 */
"use client";

import { useEffect, useId, useImperativeHandle, useRef, type RefObject, useState, useTransition } from "react";
import { ExternalLink, Pencil, Play, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmPanel, useConfirmAction, type ConfirmActionState } from "@/components/ui/confirm-action";
import { UndoToast, type UndoToastMessage } from "@/components/ui/undo-toast";
import { withObjectParticle } from "@/lib/korean-particle";
import { Input, FIELD_SURFACE_CLASS } from "@/components/ui/input";
import { PlaylistImportButton, PlaylistLayout, PLAYLIST_ACTIONS, PLAYLIST_ROW, TEXT_ACTION_CLASS } from "./DiggingLayout";
import { LEDGER_ADD_ROW_CLASS } from "@/components/student-portal/today/HomeSection";
import { SoundCloudPlayer } from "@/components/player/SoundCloudPlayer";
import { PlaylistTrackImport, type DiggingTrackImportBoard } from "@/components/digging/PlaylistTrackImport";
import {
  createDiggingPlaylist,
  deleteDiggingPlaylist,
  restoreDiggingPlaylist,
  updateDiggingPlaylist,
  type DiggingPlaylist,
} from "@/lib/actions/digging-playlists";
import {
  DIGGING_PLAYLIST_NOTE_MAX_LENGTH,
  DIGGING_PLAYLIST_TITLE_MAX_LENGTH,
  DIGGING_PLAYLIST_URL_MAX_LENGTH,
  diggingPlaylistDisplayTitle,
  normalizeDiggingPlaylistUrl,
  parseDiggingDate,
  parseDiggingPlaylistNote,
  parseDiggingPlaylistTitle,
} from "@/lib/digging-contract";
import { toKstDateInputValue } from "@/lib/date-input";
import { formatDugOn } from "@/lib/digging-day";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { useUnsavedUnloadGuard } from "@/lib/hooks/useUnsavedUnloadGuard";
import { useMarkUnsaved } from "./unsaved-mark";
import { cn } from "@/lib/utils";

const PLAYLIST_PREVIEW_COUNT = 3;

const PROVIDER_LABEL: Record<DiggingPlaylist["provider"], string> = {
  beatport: "Beatport",
  soundcloud: "SoundCloud",
};

const LABEL_CLASS = "text-ui font-medium text-foreground";
const HINT_CLASS = "text-xs text-muted-foreground";
const TEXTAREA_CLASS = cn(FIELD_SURFACE_CLASS, "w-full resize-y rounded-touch px-3 py-2.5 text-base aria-invalid:border-destructive-border aria-invalid:bg-muted md:rounded-md md:py-2 md:text-body");
// 좁은 화면 44px 터치 대상, 넓은 화면 32px 아이콘 버튼.
const ROW_ACTION_CLASS =
  "flex size-11 shrink-0 items-center justify-center rounded-touch text-secondary-foreground transition-colors duration-[var(--duration-fast)] hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 motion-reduce:transition-none md:size-8 md:rounded-md";
/** 서버 목록과 같은 순서: 디깅한 날 최근 순, 같은 날은 최근 등록순. */
function sortPlaylists(playlists: DiggingPlaylist[]): DiggingPlaylist[] {
  return [...playlists].sort((a, b) => (
    b.dugOn.localeCompare(a.dugOn)
    || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    || b.id.localeCompare(a.id)
  ));
}

function DugOnField({
  formId,
  value,
  onChange,
  disabled,
}: {
  formId: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${formId}-dug-on`} className={LABEL_CLASS}>디깅한 날</label>
      <Input
        id={`${formId}-dug-on`}
        type="date"
        required
        max={toKstDateInputValue()}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-describedby={`${formId}-dug-on-hint`}
        className="md:w-44"
      />
      <p id={`${formId}-dug-on-hint`} className={HINT_CLASS}>기본은 오늘입니다. 지난 디깅을 올릴 때 날짜를 바꿔 주세요.</p>
    </div>
  );
}

interface PlaylistSectionProps {
  /** 플레이리스트 주인 학생. 모든 쓰기 action에 대상으로 넘긴다. */
  studentId: string;
  initialPlaylists: DiggingPlaylist[];
  /** 보는 사람에 따라 빈 목록 안내만 바꾼다. 편집 권한은 서버가 정한다. */
  viewer?: "student" | "admin";
  /** 학생 본인 디깅 화면만 넘긴다. 있으면 줄마다 "트랙 가져오기"를 둔다(트랙 보드는 학생 본인만 바꾼다). */
  trackImport?: DiggingTrackImportBoard;
}

export function PlaylistSection({ studentId, initialPlaylists, viewer = "student", trackImport }: PlaylistSectionProps) {
  const headingId = useId();
  const listId = `${headingId}-list`;
  const [playlists, setPlaylists] = useState<DiggingPlaylist[]>(initialPlaylists);
  const [expanded, setExpanded] = useState(false);
  // 새로 추가·수정·되돌린 줄은 목록을 접어도 사라지지 않게 남긴다.
  const [pinnedIds, setPinnedIds] = useState<ReadonlySet<string>>(() => new Set());
  // 업무함·알림에서 날짜 자리(`#digging-day-날짜`)로 왔으면 그날 플레이리스트도 접지 않는다.
  const [locationHash, setLocationHash] = useState("");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);

  useEffect(() => {
    const syncHash = () => setLocationHash(window.location.hash.slice(1));
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  const pinPlaylist = (id: string) => {
    setPinnedIds((current) => {
      if (current.has(id)) return current;
      const next = new Set(current);
      next.add(id);
      return next;
    });
  };
  // 열린 가져오기 칸에 붙여 넣은 글이 있으면 닫거나, 다른 줄을 열거나, 그 줄을 고치기 전에 묻는다.
  // value는 확인 뒤 열 가져오기 줄(null이면 닫기)과 열 수정 폼.
  const [importDirty, setImportDirty] = useState(false);
  const importDiscard = useConfirmAction<{ importId: string | null; editId?: string }>();
  const requestImport = (next: string | null, trigger: HTMLElement | null) => {
    if (next === importingId) return;
    if (importingId !== null && importDirty) {
      importDiscard.request(trigger, { importId: next });
      return;
    }
    setImportingId(next);
    if (next === null) requestAnimationFrame(() => trigger?.focus());
  };
  const editClose = useRef<((trigger: HTMLElement | null, after: () => void) => void) | null>(null);
  const switchEdit = (id: string, trigger: HTMLElement | null) => {
    const open = () => { setEditingId(id); setMutationError(""); };
    if (editClose.current) editClose.current(trigger, open);
    else open();
  };
  const startEdit = (id: string, trigger: HTMLElement) => {
    // 수정 폼이 열리면 그 줄의 가져오기 칸은 사라진다.
    if (importingId === id && importDirty) {
      importDiscard.request(trigger, { importId: null, editId: id });
      return;
    }
    switchEdit(id, trigger);
  };
  const [mutationError, setMutationError] = useState("");
  const [isDeleting, startDelete] = useTransition();
  // 삭제는 확인 없이 바로 지우고 잠깐 "되돌리기"를 보여 준다(감사 보완 #10, 2026-11-25).
  const [undoToast, setUndoToast] = useState<UndoToastMessage | null>(null);
  const deletedRef = useRef(new Map<string, DiggingPlaylist>());
  const undoButtonRef = useRef<HTMLButtonElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const sectionRef = useRef<HTMLElement>(null);

  useBusyNavigationGuard(isDeleting);

  const focusEditButton = (playlistId: string) => {
    requestAnimationFrame(() => document.getElementById(`${headingId}-edit-${playlistId}`)?.focus());
  };

  const closeAddForm = () => {
    setAdding(false);
    // 닫힌 뒤 추가 버튼으로 초점을 돌려준다.
    requestAnimationFrame(() => addButtonRef.current?.focus());
  };

  const removePlaylist = (playlist: DiggingPlaylist, name: string) => {
    setMutationError("");
    startDelete(async () => {
      try {
        const result = await deleteDiggingPlaylist(studentId, playlist.id);
        if (!result.ok) {
          setMutationError(result.error);
          return;
        }
        setPlaylists((current) => current.filter((item) => item.id !== playlist.id));
        if (playingId === playlist.id) setPlayingId(null);
        const key = `playlist-${playlist.id}-${Date.now()}`;
        deletedRef.current.set(key, result.playlist);
        // 조사는 따옴표 안 이름의 끝 글자로 고른다("‘Beatport 플레이리스트’를").
        const particle = withObjectParticle(name).slice(name.length);
        setUndoToast({ key, message: `‘${name}’${particle} 목록에서 삭제했습니다.`, undoLabel: "되돌리기" });
        // 지운 행의 버튼이 사라져 초점이 body로 떨어지지 않게 되돌리기 버튼으로 옮긴다.
        requestAnimationFrame(() => (undoButtonRef.current ?? addButtonRef.current ?? sectionRef.current)?.focus());
      } catch {
        setMutationError("플레이리스트를 삭제하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };

  const undoDelete = () => {
    const toast = undoToast;
    const snapshot = toast ? deletedRef.current.get(toast.key) : undefined;
    setUndoToast(null);
    if (!toast || !snapshot) return;
    deletedRef.current.delete(toast.key);
    startDelete(async () => {
      try {
        const result = await restoreDiggingPlaylist(studentId, snapshot);
        if (!result.ok) {
          setMutationError(result.error);
          return;
        }
        setPlaylists((current) => (
          current.some((item) => item.id === result.playlist.id)
            ? current
            : sortPlaylists([...current, result.playlist])
        ));
        pinPlaylist(result.playlist.id);
      } catch {
        setMutationError("플레이리스트를 되돌리지 못했습니다. 다시 등록해 주세요.");
      }
    });
  };

  const visiblePlaylists = expanded
    ? playlists
    : playlists.filter((playlist, index) => (
        index < PLAYLIST_PREVIEW_COUNT
        || pinnedIds.has(playlist.id)
        || editingId === playlist.id
        || playingId === playlist.id
        || importingId === playlist.id
        || locationHash === `digging-day-${playlist.dugOn}`
      ));
  const hiddenCount = playlists.length - visiblePlaylists.length;

  return (
    <PlaylistLayout
      sectionRef={sectionRef}
      headingId={headingId}
      count={playlists.length}
      adding={adding}
      addButtonRef={addButtonRef}
      onAdd={() => { setAdding(true); setMutationError(""); }}
    >
      {adding ? (
        <PlaylistCreateForm
          studentId={studentId}
          onCancel={closeAddForm}
          onCreated={(playlist) => {
            setPlaylists((current) => sortPlaylists([playlist, ...current]));
            pinPlaylist(playlist.id);
            closeAddForm();
          }}
        />
      ) : null}

      {mutationError ? <p role="alert" className="px-3.5 py-2 text-ui text-destructive">{mutationError}</p> : null}

      {playlists.length === 0 ? (
        <p className="bg-panel px-3.5 py-8 text-ui text-muted-foreground">
          {viewer === "admin"
            ? "아직 등록한 플레이리스트가 없습니다. 학생과 함께 들을 Beatport·SoundCloud 플레이리스트 링크를 추가할 수 있습니다."
            : "아직 등록한 플레이리스트가 없습니다. Beatport·SoundCloud 플레이리스트 링크를 추가해 Stann과 함께 들어 보세요."}
        </p>
      ) : (
        <>
          <ul id={listId} className="rows-alt flex flex-col">
            {visiblePlaylists.map((playlist) => {
              const name = diggingPlaylistDisplayTitle(playlist);
              const playerId = `${headingId}-player-${playlist.id}`;
              const playing = playingId === playlist.id;
              const editing = editingId === playlist.id;
              const importing = trackImport !== undefined && importingId === playlist.id;
              const importId = `${headingId}-import-${playlist.id}`;
              const importToggle = trackImport ? (
                <PlaylistImportButton
                  importId={importId}
                  name={name}
                  importing={importing}
                  onRequest={(trigger) => requestImport(importing ? null : playlist.id, trigger)}
                />
              ) : null;
              return (
                <li key={playlist.id} className={PLAYLIST_ROW}>
                  {editing ? (
                    <PlaylistEditForm
                      closeRef={editClose}
                      studentId={studentId}
                      playlist={playlist}
                      onCancel={() => { setEditingId(null); focusEditButton(playlist.id); }}
                      onSaved={(saved) => {
                        setPlaylists((current) => sortPlaylists(current.map((item) => (item.id === saved.id ? saved : item))));
                        pinPlaylist(saved.id);
                        setEditingId(null);
                        focusEditButton(playlist.id);
                      }}
                    />
                  ) : (
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-start gap-2 md:items-center md:gap-3">
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            {playlist.provider === "beatport" ? (
                              <a
                                href={playlist.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-11 max-w-full items-center gap-1.5 self-start text-body font-medium text-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:min-h-0"
                              >
                                <span className="break-words">{name}</span>
                                <span aria-hidden="true" className="shrink-0 text-muted-foreground">↗</span>
                                <span className="sr-only">(새 탭에서 Beatport 열기)</span>
                              </a>
                            ) : (
                              <p className="break-words text-body font-medium text-foreground">{name}</p>
                            )}
                            <span className="shrink-0 font-mono text-xs text-muted-foreground">
                              <span className="sr-only">디깅한 날 </span>{formatDugOn(playlist.dugOn)} · {PROVIDER_LABEL[playlist.provider]}
                            </span>
                          </div>
                          {playlist.note ? (
                            <p className="whitespace-pre-wrap break-words text-ui text-secondary-foreground">{playlist.note}</p>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center -mr-3 md:-mr-2">
                          <button
                            id={`${headingId}-edit-${playlist.id}`}
                            type="button"
                            aria-label={`‘${name}’ 수정`}
                            onClick={(event) => startEdit(playlist.id, event.currentTarget)}
                            disabled={isDeleting}
                            className={ROW_ACTION_CLASS}
                          >
                            <Pencil className="size-4 md:size-3.5" strokeWidth={1.6} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`‘${name}’ 삭제`}
                            onClick={() => removePlaylist(playlist, name)}
                            disabled={isDeleting}
                            className={cn(ROW_ACTION_CLASS, "hover:text-destructive")}
                          >
                            <Trash2 className="size-4 md:size-3.5" strokeWidth={1.6} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      {playlist.provider === "soundcloud" ? (
                        <div className={PLAYLIST_ACTIONS}>
                          <button
                            type="button"
                            aria-expanded={playing}
                            aria-controls={playing ? playerId : undefined}
                            onClick={() => setPlayingId(playing ? null : playlist.id)}
                            className={TEXT_ACTION_CLASS}
                          >
                            {playing
                              ? <Square className="size-3 fill-current" strokeWidth={1.6} aria-hidden="true" />
                              : <Play className="size-3.5 fill-current" strokeWidth={1.6} aria-hidden="true" />}
                            {playing ? "플레이어 닫기" : "재생"}
                            <span className="sr-only">: {name}</span>
                          </button>
                          <a
                            href={playlist.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={TEXT_ACTION_CLASS}
                          >
                            <span>SoundCloud<span className="max-md:sr-only">에서 열기</span></span>
                            <ExternalLink className="size-3" strokeWidth={1.8} aria-hidden="true" />
                            <span className="sr-only">(새 탭)</span>
                          </a>
                          {importToggle}
                        </div>
                      ) : importToggle ? (
                        <div className={PLAYLIST_ACTIONS}>{importToggle}</div>
                      ) : null}
                    </div>
                  )}
                  {importing && !editing ? (
                    <div id={importId}>
                      <PlaylistTrackImport
                        playlist={playlist}
                        board={trackImport}
                        onDirtyChange={setImportDirty}
                        onRequestClose={() => requestImport(null, document.getElementById(`${importId}-toggle`))}
                      />
                      {importDiscard.isOpen ? (
                        <DiscardConfirmPanel
                          confirm={importDiscard}
                          onConfirm={() => {
                            // 다른 줄을 열면 이 패널은 확인 뒤 스스로 닫기 전에 사라지므로 여기서 닫는다.
                            const next = importDiscard.value;
                            importDiscard.close();
                            setImportDirty(false);
                            setImportingId(next?.importId ?? null);
                            if (next?.editId) {
                              switchEdit(next.editId, document.getElementById(`${headingId}-edit-${next.editId}`));
                            }
                          }}
                        />
                      ) : null}
                    </div>
                  ) : null}
                  {playlist.provider === "soundcloud" && playing ? (
                    <div id={playerId}>
                      <SoundCloudPlayer url={playlist.url} title={`${name} SoundCloud 플레이어`} variant="playlist" />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {playlists.length > PLAYLIST_PREVIEW_COUNT && (expanded || hiddenCount > 0) ? (
            <button
              type="button"
              className={LEDGER_ADD_ROW_CLASS}
              aria-expanded={expanded}
              aria-controls={listId}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? `처음 ${PLAYLIST_PREVIEW_COUNT}개만 보기` : `플레이리스트 ${hiddenCount}개 더 보기`}
            </button>
          ) : null}
        </>
      )}
      <UndoToast ref={undoButtonRef} toast={undoToast} onUndo={undoDelete} onDismiss={() => setUndoToast(null)} />
    </PlaylistLayout>
  );
}

function PlaylistCreateForm({
  studentId,
  onCreated,
  onCancel,
}: {
  studentId: string;
  onCreated: (playlist: DiggingPlaylist) => void;
  onCancel: () => void;
}) {
  const formId = useId();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [today] = useState(() => toKstDateInputValue());
  const [dugOn, setDugOn] = useState(today);
  const [urlError, setUrlError] = useState("");
  const [formError, setFormError] = useState("");
  const [isPending, startTransition] = useTransition();
  const urlRef = useRef<HTMLInputElement>(null);
  const discardConfirm = useConfirmAction();
  const dirty = url !== "" || title !== "" || note !== "" || dugOn !== today;
  useBusyNavigationGuard(isPending);
  useUnsavedUnloadGuard(dirty && !isPending);
  useMarkUnsaved(dirty);

  useEffect(() => { urlRef.current?.focus(); }, []);

  const requestClose = (trigger: HTMLElement | null) => {
    if (dirty) discardConfirm.request(trigger);
    else onCancel();
  };

  const detected = normalizeDiggingPlaylistUrl(url);
  const titleHint = detected.ok && detected.provider === "soundcloud"
    ? "비워 두면 SoundCloud에서 제목을 가져옵니다."
    : detected.ok && detected.provider === "beatport"
      ? "비워 두면 ‘Beatport 플레이리스트’로 표시합니다."
      : "선택 사항입니다. SoundCloud는 비워 두면 제목을 가져옵니다.";

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isPending) return;
    setFormError("");
    const normalized = normalizeDiggingPlaylistUrl(url);
    if (!normalized.ok) {
      setUrlError(normalized.error);
      urlRef.current?.focus();
      return;
    }
    const parsedTitle = parseDiggingPlaylistTitle(title);
    const parsedNote = parseDiggingPlaylistNote(note);
    const parsedDugOn = parseDiggingDate(dugOn, toKstDateInputValue());
    if (!parsedTitle.ok || !parsedNote.ok || !parsedDugOn.ok) {
      setFormError(!parsedTitle.ok ? parsedTitle.error : !parsedNote.ok ? parsedNote.error : !parsedDugOn.ok ? parsedDugOn.error : "");
      return;
    }
    setUrlError("");
    startTransition(async () => {
      try {
        const result = await createDiggingPlaylist(studentId, {
          url: normalized.url,
          title: parsedTitle.value,
          note: parsedNote.value,
          dugOn: parsedDugOn.value,
        });
        if (!result.ok) {
          setFormError(result.error);
          return;
        }
        onCreated(result.playlist);
      } catch {
        setFormError("플레이리스트를 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
      }
    });
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-busy={isPending}
      aria-label="플레이리스트 추가"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !isPending) {
          event.preventDefault();
          requestClose(event.target instanceof HTMLElement ? event.target : null);
        }
      }}
      className="flex flex-col gap-4 bg-panel px-3.5 py-4"
    >
      {formError ? (
        <p role="alert" className="rounded-md bg-destructive-muted px-3 py-2 text-ui text-destructive">{formError}</p>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${formId}-url`} className={LABEL_CLASS}>플레이리스트 링크</label>
        <Input
          ref={urlRef}
          id={`${formId}-url`}
          type="url"
          inputMode="url"
          autoComplete="off"
          required
          maxLength={DIGGING_PLAYLIST_URL_MAX_LENGTH}
          placeholder="https://www.beatport.com/playlists/share/…"
          value={url}
          onChange={(event) => { setUrl(event.target.value); setUrlError(""); }}
          disabled={isPending}
          aria-invalid={urlError ? true : undefined}
          aria-describedby={`${formId}-url-hint${urlError ? ` ${formId}-url-error` : ""}`}
        />
        <p id={`${formId}-url-hint`} className={HINT_CLASS}>
          Beatport 공유 링크(beatport.com/playlists/share/…) 또는 SoundCloud 플레이리스트 링크(soundcloud.com/…/sets/…)
        </p>
        {urlError ? <p id={`${formId}-url-error`} className="text-xs text-destructive">{urlError}</p> : null}
      </div>
      <DugOnField formId={formId} value={dugOn} onChange={setDugOn} disabled={isPending} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${formId}-title`} className={LABEL_CLASS}>제목 <span className="font-normal text-muted-foreground">(선택)</span></label>
        <Input
          id={`${formId}-title`}
          maxLength={DIGGING_PLAYLIST_TITLE_MAX_LENGTH}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          disabled={isPending}
          aria-describedby={`${formId}-title-hint`}
        />
        <p id={`${formId}-title-hint`} className={HINT_CLASS}>{titleHint}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${formId}-note`} className={LABEL_CLASS}>메모 <span className="font-normal text-muted-foreground">(선택)</span></label>
        <textarea
          id={`${formId}-note`}
          rows={3}
          maxLength={DIGGING_PLAYLIST_NOTE_MAX_LENGTH}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          disabled={isPending}
          className={TEXTAREA_CLASS}
        />
      </div>
      {discardConfirm.isOpen ? <DiscardConfirmPanel confirm={discardConfirm} onConfirm={onCancel} /> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={(event) => requestClose(event.currentTarget)} disabled={isPending} className="h-11 md:h-8">
          취소
        </Button>
        <Button type="submit" pending={isPending} className="h-11 md:h-8">
          {isPending ? "저장 중..." : "추가"}
        </Button>
      </div>
    </form>
  );
}

function PlaylistEditForm({
  closeRef,
  studentId,
  playlist,
  onSaved,
  onCancel,
}: {
  studentId: string;
  closeRef: RefObject<((trigger: HTMLElement | null, after: () => void) => void) | null>;
  playlist: DiggingPlaylist;
  onSaved: (playlist: DiggingPlaylist) => void;
  onCancel: () => void;
}) {
  const formId = useId();
  const initialTitle = playlist.title ?? "";
  const initialNote = playlist.note ?? "";
  const [url, setUrl] = useState(playlist.url);
  const [title, setTitle] = useState(initialTitle);
  const [note, setNote] = useState(initialNote);
  const [dugOn, setDugOn] = useState(playlist.dugOn);
  const [urlError, setUrlError] = useState("");
  const [formError, setFormError] = useState("");
  const [isPending, startTransition] = useTransition();
  const urlRef = useRef<HTMLInputElement>(null);
  const discardConfirm = useConfirmAction<() => void>();
  const dirty = url !== playlist.url || title !== initialTitle || note !== initialNote || dugOn !== playlist.dugOn;
  useBusyNavigationGuard(isPending);
  useUnsavedUnloadGuard(dirty && !isPending);
  useMarkUnsaved(dirty);

  useEffect(() => { urlRef.current?.focus(); }, []);

  const requestClose = (trigger: HTMLElement | null, after = onCancel) => {
    if (isPending) return;
    if (dirty) discardConfirm.request(trigger, after);
    else after();
  };
  useImperativeHandle(closeRef, () => requestClose);

  const detected = normalizeDiggingPlaylistUrl(url);
  const provider = detected.ok ? detected.provider : playlist.provider;
  const defaultTitle = diggingPlaylistDisplayTitle({ provider, title: null });
  const urlChanged = detected.ok && detected.url !== playlist.url;
  const titleHint = urlChanged && provider === "soundcloud"
    ? "비워 두면 SoundCloud에서 제목을 가져옵니다."
    : `비워 두면 ‘${defaultTitle}’로 표시합니다.`;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isPending) return;
    setFormError("");
    const normalized = normalizeDiggingPlaylistUrl(url);
    if (!normalized.ok) {
      setUrlError(normalized.error);
      urlRef.current?.focus();
      return;
    }
    const parsedTitle = parseDiggingPlaylistTitle(title);
    const parsedNote = parseDiggingPlaylistNote(note);
    const parsedDugOn = parseDiggingDate(dugOn, toKstDateInputValue());
    if (!parsedTitle.ok || !parsedNote.ok || !parsedDugOn.ok) {
      setFormError(!parsedTitle.ok ? parsedTitle.error : !parsedNote.ok ? parsedNote.error : !parsedDugOn.ok ? parsedDugOn.error : "");
      return;
    }
    setUrlError("");
    startTransition(async () => {
      try {
        const result = await updateDiggingPlaylist(studentId, playlist.id, {
          url: normalized.url,
          title: parsedTitle.value,
          note: parsedNote.value,
          dugOn: parsedDugOn.value,
          // 폼을 연 시점의 행과 비교해, 그 사이 학생·Stann 중 다른 쪽이 고쳤으면 덮지 않는다.
          expectedUpdatedAt: new Date(playlist.updatedAt).getTime(),
        });
        if (!result.ok) {
          setFormError(result.error);
          return;
        }
        onSaved(result.playlist);
      } catch {
        setFormError("플레이리스트를 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
      }
    });
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-busy={isPending}
      aria-label={`‘${diggingPlaylistDisplayTitle(playlist)}’ 수정`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !isPending) {
          event.preventDefault();
          requestClose(event.target instanceof HTMLElement ? event.target : null);
        }
      }}
      className="flex flex-col gap-4"
    >
      <p className="font-mono text-xs text-muted-foreground">{PROVIDER_LABEL[provider]}</p>
      {formError ? (
        <p role="alert" className="rounded-md bg-destructive-muted px-3 py-2 text-ui text-destructive">{formError}</p>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${formId}-url`} className={LABEL_CLASS}>플레이리스트 링크</label>
        <Input
          ref={urlRef}
          id={`${formId}-url`}
          type="url"
          inputMode="url"
          autoComplete="off"
          required
          maxLength={DIGGING_PLAYLIST_URL_MAX_LENGTH}
          value={url}
          onChange={(event) => { setUrl(event.target.value); setUrlError(""); }}
          disabled={isPending}
          aria-invalid={urlError ? true : undefined}
          aria-describedby={`${formId}-url-hint${urlError ? ` ${formId}-url-error` : ""}`}
        />
        <p id={`${formId}-url-hint`} className={HINT_CLASS}>
          Beatport 공유 링크(beatport.com/playlists/share/…) 또는 SoundCloud 플레이리스트 링크(soundcloud.com/…/sets/…)
        </p>
        {urlError ? <p id={`${formId}-url-error`} className="text-xs text-destructive">{urlError}</p> : null}
      </div>
      <DugOnField formId={formId} value={dugOn} onChange={setDugOn} disabled={isPending} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${formId}-title`} className={LABEL_CLASS}>제목</label>
        <Input
          id={`${formId}-title`}
          maxLength={DIGGING_PLAYLIST_TITLE_MAX_LENGTH}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={defaultTitle}
          disabled={isPending}
          aria-describedby={`${formId}-title-hint`}
        />
        <p id={`${formId}-title-hint`} className={HINT_CLASS}>{titleHint}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${formId}-note`} className={LABEL_CLASS}>메모</label>
        <textarea
          id={`${formId}-note`}
          rows={3}
          maxLength={DIGGING_PLAYLIST_NOTE_MAX_LENGTH}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          disabled={isPending}
          className={TEXTAREA_CLASS}
        />
      </div>
      {discardConfirm.value && !isPending ? <DiscardConfirmPanel confirm={discardConfirm} onConfirm={discardConfirm.value} /> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={(event) => requestClose(event.currentTarget)} disabled={isPending} className="h-11 md:h-8">
          취소
        </Button>
        <Button type="submit" pending={isPending} className="h-11 md:h-8">
          {isPending ? "저장 중..." : "저장"}
        </Button>
      </div>
    </form>
  );
}

/** 바뀐 내용이 있는 폼을 닫기 전 확인(취소 우선). */
function DiscardConfirmPanel({
  confirm,
  onConfirm,
}: {
  confirm: Pick<ConfirmActionState<unknown>, "close">;
  onConfirm: () => void;
}) {
  return (
    <ConfirmPanel
      confirm={confirm}
      message="작성 중인 내용이 있습니다. 저장하지 않고 닫을까요?"
      confirmLabel="저장하지 않고 닫기"
      onConfirm={onConfirm}
    />
  );
}
