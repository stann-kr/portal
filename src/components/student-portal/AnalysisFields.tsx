import type { ComponentProps, ReactNode } from "react";
import { Plus, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SkeletonText } from "@/components/ui/skeleton";
import { MIX_ANALYSIS_ONE_LINER_MAX_LENGTH, type MixAnalysisDraft } from "@/lib/mix-analysis";
import { cn } from "@/lib/utils";

type Fields = Omit<MixAnalysisDraft, "entries"> & { mediaUrl: string };

type AnalysisControls = {
  fields: Fields;
  update: (patch: Partial<Fields>) => void;
  showLinkInput: boolean;
  onEditLink: () => void;
  playbackBlocked: boolean;
  canAddNow: boolean;
  addNow: () => void;
  count: number;
  onAddEntry: () => void;
  onClose: () => void;
  notice?: string | null;
  editing: boolean;
  disabled: boolean;
  isPending: boolean;
  canSubmit: boolean;
};

export function AnalysisFields({
  title, dueLabel, brief, controls, formProps, analysisValue, player, accountNotice, entries, draftStatus,
}: {
  title: ReactNode;
  dueLabel: ReactNode;
  brief?: ReactNode;
  controls?: AnalysisControls;
  formProps?: Pick<ComponentProps<"form">, "action" | "aria-label" | "onBlur" | "onKeyDown" | "onSubmit">;
  analysisValue?: string;
  player?: ReactNode;
  accountNotice?: ReactNode;
  entries?: ReactNode;
  draftStatus?: ReactNode;
}) {
  const {
    fields, update = () => {}, showLinkInput = true, onEditLink, playbackBlocked,
    canAddNow, addNow, count, onAddEntry, onClose, notice,
    editing, disabled = true, isPending = false, canSubmit,
  } = controls ?? {};
  const { mediaUrl = "", rating = null, recommended = false, oneLiner = "" } = fields ?? {};

  const linkField = (
    <div className={cn("flex flex-col gap-1.5 max-md:px-5 max-md:pt-4", !showLinkInput && "@max-[900px]:hidden")}>
      <label htmlFor="analysis-media-url" className="text-ui font-semibold text-secondary-foreground">믹스셋 링크</label>
      <Input
        id="analysis-media-url"
        name="mediaUrl"
        type="url"
        placeholder="YouTube 또는 SoundCloud 링크"
        value={mediaUrl}
        onChange={(event) => update({ mediaUrl: event.target.value })}
        required
        disabled={disabled}
        className="md:h-11 md:rounded-touch md:text-base @min-[900px]:h-9 @min-[900px]:rounded-md @min-[900px]:text-sm"
      />
    </div>
  );

  return (
    <div className="@container">
      <form
        {...formProps}
        className="flex flex-col md:gap-5 @min-[720px]:grid @min-[720px]:grid-cols-[minmax(0,1.3fr)_minmax(320px,1fr)] @min-[720px]:items-start @min-[720px]:gap-7 @min-[900px]:grid-cols-[minmax(0,3fr)_minmax(340px,2fr)] @min-[900px]:gap-10"
      >
        {analysisValue !== undefined ? <input type="hidden" name="analysis" value={analysisValue} /> : null}

        {/* 좁은 화면 머리(넓은 화면은 페이지가 위치·제목을 그린다). 플레이어는 order로 이 위에 놓인다. */}
        <div className="flex flex-col gap-0.5 px-5 pt-4 md:hidden">
          <h1 className="text-xl font-semibold tracking-title">{title}</h1>
          <p className="text-ui text-muted-foreground">
            {dueLabel}
            {!showLinkInput ? (
              <>
                {" · 링크를 바꾸려면 "}
                <button type="button" onClick={onEditLink} className="inline-flex h-11 items-center text-secondary-foreground underline underline-offset-[3px]">
                  링크 고치기
                </button>
              </>
            ) : null}
          </p>
          {brief}
        </div>

        {/* 왼쪽(좁은 화면은 위): 링크·플레이어·지금 위치 추가. 좁은 화면은 묶음이 사라져(contents) 플레이어가 맨 위로 간다.
            한 칸 md(태블릿 세로)는 묶음이 불투명 막대로 위에 붙고, 두 칸은 오른쪽만 스크롤되게 왼쪽에 붙는다. */}
        <div className="flex min-w-0 flex-col gap-2.5 max-md:contents md:sticky md:top-0 md:z-20 md:border-b md:border-border md:bg-background md:pb-3 @min-[720px]:top-6 @min-[720px]:z-auto @min-[720px]:border-b-0 @min-[720px]:bg-transparent @min-[720px]:pb-0 @min-[900px]:gap-3">
          {linkField}
          {player}
          <div className="hidden md:flex md:flex-col md:gap-1 @min-[900px]:flex-row @min-[900px]:flex-wrap @min-[900px]:items-center @min-[900px]:gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={addNow}
              disabled={disabled || !canAddNow}
              aria-keyshortcuts="Alt+M"
              className="h-11 gap-2 rounded-lg text-sm font-medium @min-[900px]:h-8 @min-[900px]:gap-1.5 @min-[900px]:rounded-md @min-[900px]:text-ui @min-[900px]:font-normal"
            >
              <Plus className="size-4 @min-[900px]:size-3.5" strokeWidth={1.8} aria-hidden="true" />
              지금 위치로 한 줄 추가
            </Button>
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span>{playbackBlocked ? "재생을 복구할 때까지 시점은 직접 적어 주세요." : "⌥M · 들으면서 누르면 그 시점이 적힌 줄이 생깁니다"}</span>
              {!showLinkInput ? (
                <>
                  <span aria-hidden="true" className="text-faint @min-[900px]:hidden">·</span>
                  <button
                    type="button"
                    onClick={onEditLink}
                    className="inline-flex h-8 items-center text-secondary-foreground underline underline-offset-[3px] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring @min-[900px]:hidden"
                  >
                    링크 고치기
                  </button>
                </>
              ) : null}
            </p>
          </div>
          {notice ? <p role="status" className="text-xs text-muted-foreground max-md:px-5">{notice}</p> : null}
        </div>

        {/* 오른쪽(좁은 화면은 아래): 머리(좁은 화면)·평가·시점 메모·제출 */}
        <div className="flex min-w-0 flex-col gap-[18px] px-5 pt-4 md:gap-5 md:px-0 md:pt-0 @min-[900px]:gap-6">
          <div className="flex flex-col gap-[18px] md:gap-5 @min-[900px]:gap-6">
            {accountNotice}
            <div className="flex items-center justify-between gap-3 md:flex-wrap md:gap-x-4 md:gap-y-2 @min-[900px]:flex-col @min-[900px]:items-stretch @min-[900px]:gap-6">
              <fieldset className="flex flex-col gap-2" disabled={disabled}>
                <legend className="sr-only mb-2 text-ui font-semibold text-secondary-foreground @min-[900px]:not-sr-only">종합 평점</legend>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((value) => {
                    const filled = rating !== null && value <= rating;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-label={`평점 ${value}점`}
                        aria-pressed={rating === value}
                        onClick={() => update({ rating: rating === value ? null : value })}
                        className={cn(
                          "flex size-11 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 @min-[900px]:size-9",
                          filled ? "text-foreground" : "text-faint hover:text-secondary-foreground",
                        )}
                      >
                        <Star className="size-[22px]" fill={filled ? "currentColor" : "none"} strokeWidth={1.6} aria-hidden="true" />
                      </button>
                    );
                  })}
                  <span className="ml-1.5 hidden font-mono text-ui text-secondary-foreground md:inline @min-[900px]:ml-2">
                    {rating === null ? "– / 5" : `${rating} / 5`}
                  </span>
                </div>
              </fieldset>
              <label className="flex min-h-11 items-center gap-2 text-body @min-[900px]:min-h-0 @min-[900px]:gap-2.5">
                <input
                  type="checkbox"
                  checked={recommended}
                  onChange={(event) => update({ recommended: event.target.checked })}
                  disabled={disabled}
                  className="size-5 accent-primary @min-[900px]:size-[18px]"
                />
                추천 믹스
                <span className="hidden text-xs text-muted-foreground md:inline @min-[720px]:hidden @min-[900px]:inline">다른 학생에게도 권하고 싶은 셋</span>
              </label>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="analysis-one-liner" className="text-ui font-semibold text-secondary-foreground">한줄평</label>
              <Input
                id="analysis-one-liner"
                type="text"
                value={oneLiner}
                maxLength={MIX_ANALYSIS_ONE_LINER_MAX_LENGTH}
                onChange={(event) => update({ oneLiner: event.target.value })}
                placeholder="이 셋을 한 문장으로"
                disabled={disabled}
                className="md:h-11 md:rounded-touch md:text-base @min-[900px]:h-9 @min-[900px]:rounded-md @min-[900px]:text-sm"
              />
            </div>

            <section aria-labelledby="analysis-entries-write-heading" className="flex flex-col">
              <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2">
                <h2 id="analysis-entries-write-heading" className="text-ui font-semibold text-secondary-foreground">
                  시점 메모 <span className="font-mono font-normal text-muted-foreground">{count ?? <SkeletonText className="w-[1ch]" />}</span>
                </h2>
                <span className="hidden text-xs text-muted-foreground md:inline">시점 순으로 정렬됩니다</span>
              </div>
              {entries}
              <button
                type="button"
                onClick={onAddEntry}
                disabled={disabled}
                className="mt-2 inline-flex h-11 items-center self-start text-ui text-secondary-foreground underline underline-offset-[3px] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 @min-[900px]:h-8"
              >
                시점 없이 한 줄 추가
              </button>
            </section>

            {draftStatus}

            {/* 넓은 화면 제출 줄(두 칸 태블릿은 안내를 빼고 오른쪽에 모은다) */}
            <div className="hidden items-center justify-between gap-3 border-t border-border pt-4 md:flex @min-[720px]:justify-end @min-[900px]:justify-between">
              <span className="text-xs text-muted-foreground @min-[720px]:hidden @min-[900px]:inline">작성 중인 내용은 임시 저장되어 다른 기기에서도 이어 쓸 수 있습니다.</span>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="lg" className="h-11 @min-[900px]:h-10" onClick={onClose} disabled={isPending}>
                  닫기
                </Button>
                <Button type="submit" size="lg" className="h-11 @min-[900px]:h-10" disabled={disabled || !canSubmit} pending={isPending}>
                  {isPending ? (editing ? "저장 중..." : "제출 중...") : editing ? "수정 저장" : "제출"}
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* 좁은 화면 아래 막대: 지금 위치 추가 · 제출 */}
        <div className="sticky bottom-0 z-10 mt-4 grid grid-cols-[minmax(0,1fr)_96px] gap-2 border-t border-border bg-background px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2.5 md:hidden">
          <Button type="button" variant="outline" className="h-12 text-[15px]" onClick={addNow} disabled={disabled || !canAddNow}>
            <Plus className="size-4" strokeWidth={1.8} aria-hidden="true" />
            지금 위치 추가
          </Button>
          <Button type="submit" className="h-12 text-[15px]" disabled={disabled || !canSubmit} pending={isPending}>
            {isPending ? "저장 중..." : editing ? "저장" : "제출"}
          </Button>
        </div>
      </form>
    </div>
  );
}
