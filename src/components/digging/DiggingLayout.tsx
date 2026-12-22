import type { ReactNode, Ref } from "react";
import { Plus } from "lucide-react";
import { SectionHeader } from "@/components/ui/section-header";
import { SkeletonText } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { TrackTools } from "./TrackTools";

export const TEXT_ACTION_CLASS =
  "inline-flex h-11 items-center gap-1.5 rounded-touch px-2 text-ui text-secondary-foreground transition-colors duration-[var(--duration-fast)] hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:fine-hover:h-8 md:rounded-md";

export const PLAYLIST_ROW = "flex flex-col gap-3 px-3.5 py-3";
export const PLAYLIST_ACTIONS = "-ml-2 flex flex-wrap items-center gap-1";
export const TRACK_BOARD = "@container flex flex-col gap-3 md:gap-6";

export function TrackHeading() {
  return <h2 className="band flex-1 text-ui font-semibold tracking-[0.02em] text-foreground">트랙</h2>;
}

export function PendingTracks({ readonly = false }: { readonly?: boolean }) {
  return (
    <div className={TRACK_BOARD}>
      <TrackTools heading={<TrackHeading />} readonly={readonly} />
      <div className="flex flex-col gap-3">
        <SkeletonText />
        <SkeletonText className="w-2/3" />
      </div>
    </div>
  );
}

export function PlaylistImportButton({ importId, name, importing = false, onRequest }: {
  importId?: string;
  name?: string;
  importing?: boolean;
  onRequest?: (trigger: HTMLButtonElement) => void;
}) {
  return (
    <button
      id={importId ? `${importId}-toggle` : undefined}
      type="button"
      aria-expanded={importing}
      aria-controls={importing ? importId : undefined}
      onClick={onRequest ? (event) => onRequest(event.currentTarget) : undefined}
      className={cn(TEXT_ACTION_CLASS, "aria-expanded:bg-muted aria-expanded:font-medium aria-expanded:text-foreground")}
    >
      트랙 가져오기
      {name ? <span className="sr-only">: {name}</span> : null}
    </button>
  );
}

export function DiggingLayout({ children }: { children?: ReactNode }) {
  return (
    <div className="px-5 pb-8 pt-4 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-14">
      <div className="flex max-w-[1120px] flex-col gap-8 md:gap-12 md:mx-auto">
        {/* 좁은 화면은 위쪽 막대가 화면 이름을 맡으므로 제목은 화면 읽기에만 남긴다. */}
        <header className="sr-only md:not-sr-only md:flex md:flex-col md:gap-1">
          <h1 className="text-display font-semibold tracking-display">디깅 보드</h1>
          <p className="text-body text-secondary-foreground">플레이리스트를 모아 두고, 찾은 트랙에 평가와 메모를 남깁니다. 칸을 눌러 바로 고칩니다.</p>
        </header>
        {children ?? (
          <>
            <PlaylistLayout headingId="pending-playlist" canImport />
            <PendingTracks />
          </>
        )}
      </div>
    </div>
  );
}

export function PlaylistLayout({ sectionRef, headingId, count, adding, addButtonRef, onAdd, canImport, children }: {
  sectionRef?: Ref<HTMLElement>;
  headingId: string;
  count?: number;
  adding?: boolean;
  addButtonRef?: Ref<HTMLButtonElement>;
  onAdd?: () => void;
  canImport?: boolean;
  children?: ReactNode;
}) {
  return (
    <section ref={sectionRef} tabIndex={-1} aria-labelledby={headingId} className="flex flex-col gap-3 outline-none">
      <SectionHeader
        title="플레이리스트"
        titleId={headingId}
        count={count ?? <SkeletonText className="w-[1ch]" />}
        className="max-md:min-h-11 max-md:justify-center max-md:pb-0"
        action={!adding ? (
          <button
            ref={addButtonRef}
            type="button"
            onClick={onAdd}
            className={cn(TEXT_ACTION_CLASS, "-mr-2")}
          >
            <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
            플레이리스트 추가
          </button>
        ) : null}
      />

      {children ?? (
        <ul className="rows-alt flex flex-col">
          <li className={PLAYLIST_ROW}>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="font-mono text-xs"><SkeletonText /></span>
              <span className="inline-flex min-h-11 items-center text-body md:min-h-0">
                <span><SkeletonText className="w-44" /></span>
              </span>
            </div>
            {canImport ? <div className={PLAYLIST_ACTIONS}><PlaylistImportButton /></div> : null}
          </li>
        </ul>
      )}
    </section>
  );
}
