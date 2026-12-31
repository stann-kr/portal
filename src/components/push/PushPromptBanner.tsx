"use client";

import { useCommunityMember } from "@/components/app-shell/CommunityMember";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPushSetup } from "@/lib/actions/push";
import { enablePushOnThisDevice, requestOpenNotificationSettings } from "./enable-device";
import { readPushOwner, subscribePushOwner } from "./push-client";
import { readPromptKind, rememberDismiss, type PromptKind } from "./prompt";

const readServerPromptKind = (): PromptKind => "hidden";

const COPY = {
  ask: "‘알림 받기’를 누르고 ‘허용’을 골라 주세요.",
  blocked: "지금은 알림이 차단돼 있습니다. ‘켜는 방법’을 보고 다시 허용해 주세요.",
  install: "먼저 홈 화면에 Portal을 추가해 주세요. 그림으로 안내합니다.",
  "in-app": "지금은 다른 앱 안에서 열려 있습니다. 브라우저에서 열어 주세요.",
  unsupported: "이 브라우저에서는 알림을 받을 수 없습니다. 다른 브라우저에서 열어 주세요.",
  admin: "과제 제출·학생이 옮긴 레슨·새 질문과 학생 답글을 바로 알려 드립니다.",
} as const;

/** 홈·업무함 맨 위의 "알림 받기" 줄(캔버스 PushPrompt 보드). 누르면 바로 브라우저 허용 창을 띄운다. */
export function PushPromptBanner({ ownerId, isAdmin }: { ownerId: string; isAdmin: boolean }) {
  // 보일지는 이 기기의 값만으로 바로 정한다. 서버 응답을 기다렸다 띄우면 읽던 목록이 뒤늦게 아래로 밀린다.
  const member = useCommunityMember();
  const view = useStudentView();
  const kind = useSyncExternalStore(subscribePushOwner, () => view ? "hidden" : readPromptKind(ownerId, isAdmin), readServerPromptKind);
  const [closed, setClosed] = useState(false);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 허용 창은 누른 자리에서 바로 띄워야 하므로 공개키를 미리 받아 둔다. 받지 못해도 학생은 방법을 볼 수 있다.
  useEffect(() => {
    if (kind !== "ask") return;
    let cancelled = false;
    void getPushSetup(null)
      .then((setup) => {
        if (cancelled) return;
        setPublicKey(setup.publicKey);
        setUnavailable(!setup.publicKey);
      })
      .catch(() => { if (!cancelled) setUnavailable(true); });
    return () => { cancelled = true; };
  }, [kind]);

  if (closed || kind === "hidden" || (isAdmin && unavailable)) return null;

  const dismiss = () => {
    rememberDismiss(Date.now());
    setClosed(true);
  };

  const enable = () => {
    if (!publicKey || pending) return;
    setPending(true);
    setError(null);
    void enablePushOnThisDevice(publicKey, ownerId).then((result) => {
      setPending(false);
      if (result.kind === "failed") setError(result.error);
      else if (result.kind === "blocked" && isAdmin) setClosed(true);
      else if (result.kind === "enabled" && !readPushOwner()) setClosed(true);
    });
  };

  const install = kind === "install";
  const canEnable = kind === "ask" && !unavailable;
  return (
    <section
      aria-labelledby="push-prompt-title"
      className="flex flex-col gap-3 bg-panel max-sm:flex-row max-sm:items-center max-sm:gap-1 max-sm:px-3 max-sm:py-1 px-4 py-3.5 md:flex-row md:items-center md:gap-4"
    >
      <div className="flex min-w-0 flex-1 gap-2.5 md:items-center md:gap-4">
        <Bell className="max-sm:hidden mt-0.5 size-[18px] shrink-0 text-secondary-foreground md:mt-0" strokeWidth={1.6} aria-hidden="true" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="push-prompt-title" className="text-md font-medium text-foreground md:text-body">
            <span className="sm:hidden">포탈 알림</span>
            <span className="max-sm:hidden">{member ? "공지와 커뮤니티 소식을 받아 보세요." : !isAdmin ? "과제 피드백과 새 과제, 레슨 일정 변경을 바로 알려 드립니다." : install ? "홈 화면에 추가하면 알림을 받을 수 있습니다" : "이 기기에서 포탈 알림을 받을까요?"}</span>
          </h2>
          <p className="text-ui text-muted-foreground max-sm:hidden">
            {isAdmin ? (install ? "iPhone은 홈 화면에 추가한 앱에서만 포탈 알림을 받습니다." : COPY.admin)
              : unavailable && kind === "ask" ? "지금은 알림을 켤 수 없습니다. 잠시 후 다시 시도해 주세요." : COPY[kind]}
          </p>
          {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 max-sm:gap-1 md:shrink-0">
        <Button
          type="button"
          variant="outline"
          className="h-11 flex-1 px-2 rounded-touch text-md md:fine-hover:h-8 md:flex-none md:rounded-md md:bg-transparent md:text-ui md:text-secondary-foreground"
          disabled={pending}
          onClick={dismiss}
        >
          나중에
        </Button>
        <Button type="button" className="h-11 px-3 text-md sm:hidden" disabled={pending} onClick={requestOpenNotificationSettings}>
          켜는 방법
        </Button>
        {!isAdmin && canEnable ? (
          <Button type="button" variant="outline" className="max-sm:hidden h-11 flex-1 px-2 text-md md:fine-hover:h-8 md:flex-none md:text-ui" disabled={pending} onClick={requestOpenNotificationSettings}>
            켜는 방법
          </Button>
        ) : null}
        <Button
          type="button"
          className="max-sm:hidden h-11 flex-1 px-2 rounded-touch text-md md:fine-hover:h-8 md:flex-none md:rounded-md md:text-ui"
          pending={pending}
          disabled={canEnable && !publicKey}
          onClick={canEnable ? enable : requestOpenNotificationSettings}
        >
          {canEnable ? "알림 받기" : isAdmin ? "방법 보기" : "켜는 방법"}
        </Button>
      </div>
    </section>
  );
}
