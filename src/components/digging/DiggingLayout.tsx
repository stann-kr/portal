import type { ReactNode, Ref } from "react";
import { Plus } from "lucide-react";
import { PageFrame, PageHeader } from "@/components/ui/page-frame";
import { SectionHeader } from "@/components/ui/section-header";
import { SkeletonText } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { TrackTools } from "./TrackTools";

export const TEXT_ACTION_CLASS =
  "inline-flex h-11 items-center gap-1.5 rounded-touch px-2 text-ui text-secondary-foreground transition-colors duration-[var(--duration-fast)] hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:fine-hover:h-8 md:rounded-md";

export const PLAYLIST_ROW = "flex flex-col gap-3 px-3.5 py-3";
export const PLAYLIST_ACTIONS = "-mb-1.5 -ml-2 flex flex-wrap items-center gap-1";
export const TRACK_BOARD = "@container flex flex-col gap-3";

export function TrackHeading() {
  return <SectionHeader title="트랙" />;
}

export function PendingTracks({ readonly = false }: { readonly?: boolean }) {
  return (
    <div className={TRACK_BOARD}>
      <TrackTools heading={<TrackHeading />} readonly={readonly} />
      <div className="flex flex-col gap-3 px-3.5">
        <SkeletonText />
        <SkeletonText className="w-2/3" />
      </div>
    </div>
  );
}

/** 탭 줄의 뼈대. 글자는 정해져 있고 개수만 기다린다. */
export function PendingDiggingTabs() {
  return (
    <div aria-hidden="true" className="flex h-11 w-full gap-0.5 md:w-auto md:self-start md:fine-hover:h-8">
      {["트랙", "아티스트", "레이블"].map((label, index) => (
        <span key={label} className={cn(
          "inline-flex flex-1 items-center justify-center gap-1.5 bg-muted px-3 text-md text-secondary-foreground touch:min-h-11 md:flex-none md:text-ui",
          index === 0 && "bg-foreground font-medium text-background",
        )}>
          {label} <SkeletonText className="w-[1ch]" />
        </span>
      ))}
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
    <PageFrame>
        <PageHeader
          title="디깅 보드"
          description="플레이리스트를 모아 두고, 찾은 트랙에 평가와 메모를 남깁니다. 칸을 눌러 바로 고칩니다."
          className="max-md:sr-only"
        />
        {children ?? (
          <>
            <PendingDiggingTabs />
            <PlaylistLayout headingId="pending-playlist" canImport />
            <PendingTracks />
          </>
        )}
    </PageFrame>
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
    <section ref={sectionRef} tabIndex={-1} aria-labelledby={headingId} className="flex flex-col outline-none">
      <SectionHeader
        title="플레이리스트"
        titleId={headingId}
        count={count ?? <SkeletonText className="w-[1ch]" />}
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
