"use client";

import { StudentSettingSection } from "./StudentSettingSection";
import { useState } from "react";
import { Check } from "lucide-react";
import { AccountStatusRow } from "@/components/admin/OneTimeSecret";
import { ACCOUNT_BODY_CLASS } from "@/components/admin/StudentAccountLayout";
import { Button } from "@/components/ui/button";
import { ChoiceGroup, type ChoiceOption } from "@/components/ui/choice-group";
import { saveStudentGuideAccess, type StudentGuideAccessView } from "@/lib/actions/guideAccess";
import type { GuideAccessSetting } from "@/lib/guide-access";
import { cn } from "@/lib/utils";

const SETTING_OPTIONS: readonly ChoiceOption<GuideAccessSetting>[] = [
  { value: "CLOSED", label: "닫힘" },
  { value: "ALL", label: "전체" },
  { value: "SELECTED", label: "선택" },
];

const SAVE_ERROR = "가이드 열람 설정을 저장하지 못했습니다. 다시 시도해 주세요.";

/** 상태 줄의 값: 닫힘 / 전체 · N개 페이지 / 선택 · N개 중 M개. */
export function describeGuideAccess(setting: GuideAccessSetting, pageCount: number, openCount: number): string {
  if (setting === "ALL") return `전체 · ${pageCount}개 페이지`;
  if (setting === "SELECTED") return `선택 · ${pageCount}개 중 ${openCount}개`;
  return "닫힘";
}

/** 저장된 값과 다른 페이지. 화면 순서와 같게 목차 순서로 준다. */
function changedPages(saved: StudentGuideAccessView, openIds: ReadonlySet<string>) {
  const before = new Set(saved.pageIds);
  const ids = saved.pages.map((page) => page.id);
  return {
    open: ids.filter((id) => openIds.has(id) && !before.has(id)),
    close: ids.filter((id) => !openIds.has(id) && before.has(id)),
  };
}

/**
 * 학생 상세 · 개요의 "가이드" 구획(GuideAccess 보드): 이 학생이 가이드를 볼 수 있는지와 열어 줄 페이지.
 * 여러 페이지를 고른 뒤 "저장"으로 한 번에 적용한다. 저장하기 전에는 학생에게 바뀌는 것이 없다.
 * 저장하지 못하면 고른 값을 그대로 두고 이유를 알린다.
 */
export function GuideAccessControl({ headingId, studentId, studentName, initial, member }: { member?: boolean; headingId?: string; studentId: string; studentName?: string; initial: StudentGuideAccessView }) {
  const [saved, setSaved] = useState(initial);
  const [setting, setSetting] = useState<GuideAccessSetting>(initial.setting);
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set(initial.pageIds));
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const changes = changedPages(saved, openIds);
  const changeCount = changes.open.length + changes.close.length + (setting === saved.setting ? 0 : 1);

  // 서버 값이 새로 오면 바탕만 바꾸고, 아직 저장하지 않은 선택은 그 위에 다시 얹는다. 저장 중에는 끝난 뒤에 맞춘다.
  const [source, setSource] = useState(initial);
  if (initial !== source && status !== "saving") {
    setSource(initial);
    const next = new Set(initial.pageIds);
    for (const id of changes.open) next.add(id);
    for (const id of changes.close) next.delete(id);
    if (setting === saved.setting) setSetting(initial.setting);
    setSaved(initial);
    setOpenIds(next);
  }
  const pages = saved.pages;

  /** 고르는 순간 앞선 저장 결과 표시는 지운다. */
  const edit = (change: () => void) => {
    change();
    setStatus("idle");
    setError(null);
  };

  const togglePage = (pageId: string, open: boolean) =>
    edit(() =>
      setOpenIds((current) => {
        const next = new Set(current);
        if (open) next.add(pageId);
        else next.delete(pageId);
        return next;
      }),
    );

  const revert = () =>
    edit(() => {
      setSetting(saved.setting);
      setOpenIds(new Set(saved.pageIds));
    });

  const save = async () => {
    setStatus("saving");
    setError(null);
    let failure: string | null = null;
    try {
      const result = await saveStudentGuideAccess(studentId, { setting, ...changes });
      if (!result.ok) failure = result.error;
    } catch {
      failure = SAVE_ERROR;
    }
    if (failure) {
      setError(failure);
      setStatus("idle");
      return;
    }
    setSaved({ setting, pageIds: pages.filter((page) => openIds.has(page.id)).map((page) => page.id), pages });
    setStatus("saved");
  };

  const saving = status === "saving";
  const openCount = pages.filter((page) => openIds.has(page.id)).length;
  const hint =
    setting === "CLOSED"
      ? member ? "닫힘이면 메뉴에 가이드가 보이지 않습니다." : "닫힘이면 학생 메뉴에 가이드가 보이지 않습니다."
      : setting === "ALL"
        ? "나중에 만든 페이지도 함께 열립니다."
        : pages.length === 0
          ? "아직 만든 가이드 페이지가 없습니다."
          : openCount === 0
            ? member ? "고른 페이지가 없으면 닫힘과 같습니다." : "고른 페이지가 없으면 학생에게는 닫힘과 같습니다."
            : null;

  const body = (
    <div className={cn(ACCOUNT_BODY_CLASS, "gap-2")}>
      <AccountStatusRow label="열람">{describeGuideAccess(setting, pages.length, openCount)}</AccountStatusRow>
      {studentName ? <p className="text-ui text-secondary-foreground">{studentName} 학생의 열람 범위를 고른 뒤 저장하세요.</p> : null}
      <ChoiceGroup label="가이드 열람" labelHidden options={SETTING_OPTIONS} value={setting} onChange={(next) => edit(() => setSetting(next))} disabled={saving} variant="segment" />
      {hint ? <p className="text-ui text-muted-foreground">{hint}</p> : null}
      {setting === "SELECTED" && pages.length > 0 ? (
        <fieldset disabled={saving} className="flex min-w-0 flex-col">
          <legend className="pb-1 text-xs text-muted-foreground">열어 줄 페이지</legend>
          <div className="-mx-2 flex pb-1">
            <Button type="button" variant="ghost" size="sm" disabled={openCount === pages.length} onClick={() => edit(() => setOpenIds(new Set(pages.map((page) => page.id))))}>
              모두 선택
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={openCount === 0} onClick={() => edit(() => setOpenIds(new Set()))}>
              모두 해제
            </Button>
          </div>
          {pages.map((page) => {
            const checked = openIds.has(page.id);
            return (
              <label
                key={page.id}
                className={cn(
                  "-mx-3.5 flex min-h-11 cursor-pointer items-center gap-2.5 px-3.5 py-1.5 text-body even:bg-row press-row md:fine-hover:min-h-8 md:text-ui",
                  checked ? "text-foreground" : "text-secondary-foreground",
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) => togglePage(page.id, event.target.checked)}
                  className="size-4 shrink-0 accent-[var(--color-foreground)] md:size-3.5"
                />
                <span className="min-w-0 break-words">{page.title}</span>
              </label>
            );
          })}
        </fieldset>
      ) : null}
      <div className="flex min-h-11 flex-wrap items-center gap-2 md:min-h-8">
        <p role="status" className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground">
          {saving ? (
            "저장 중…"
          ) : changeCount > 0 ? (
            `바꾼 항목 ${changeCount}개 · 아직 저장하지 않음`
          ) : status === "saved" ? (
            <>
              <Check className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
              저장됨
            </>
          ) : null}
        </p>
        {changeCount > 0 ? (
          <>
            <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={revert}>
              되돌리기
            </Button>
            <Button type="button" size="sm" pending={saving} onClick={() => void save()}>
              저장
            </Button>
          </>
        ) : null}
      </div>
      {error ? <p role="alert" className="text-ui text-destructive">{error}</p> : null}
    </div>
  );
  return headingId ? (
    <StudentSettingSection headingId={headingId} title="가이드 열람" status={describeGuideAccess(saved.setting, saved.pages.length, saved.pageIds.length)}>
      {body}
    </StudentSettingSection>
  ) : body;
}
