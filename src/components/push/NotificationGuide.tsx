"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { absolutePortalUrl, shareOrCopyLink } from "@/components/ui/CopyLinkButton";
import { GuidePicture } from "./GuidePicture";
import { GUIDE_STEPS, guideStep } from "./guide-steps";
import { readAppleHomeScreenApp, readPushPlatform, readPushSupport, type PushPlatform } from "./push-client";

const platforms = { iphone: "iPhone", android: "Android", computer: "컴퓨터" } as const;
const blockedSteps = {
  iphone: "기기의 설정 → 알림 → Portal에서 ‘알림 허용’을 켭니다.",
  android: "Chrome 주소창 왼쪽의 사이트 정보를 엽니다. 보이지 않으면 더 보기(⋮)에서 ‘사이트 관리’나 ‘사이트 제어’를 엽니다. ‘권한’에서 알림을 켭니다.",
  computer: "Chrome 주소창 왼쪽의 사이트 정보 아이콘을 누르고 ‘알림’을 허용합니다. 다른 브라우저에서는 사이트 설정을 확인합니다.",
};

function OpenInBrowser({ platform }: { platform: PushPlatform }) {
  const [result, setResult] = useState("");
  const browser = platform === "iphone" ? "Safari" : "Chrome";
  async function copy() {
    const url = absolutePortalUrl(window.location.origin, "/dashboard?notifications=1");
    const status = await shareOrCopyLink(url, { navigator, preferShare: false });
    setResult(status === "copied" ? "주소를 복사했습니다." : "이 주소를 길게 눌러 복사합니다. " + url);
  }
  return (
    <div className="flex flex-col items-start gap-1 bg-row px-3 py-2 text-ui">
      <p>다른 앱 안에서는 알림을 켤 수 없습니다. 메뉴에서 ‘브라우저로 열기’를 고르거나 주소를 복사해 {browser}에 붙여 넣습니다.</p>
      <Button type="button" variant="secondary" className="h-11" onClick={copy}>주소 복사</Button>
      <p role="status" className="max-w-full break-all select-text empty:hidden">{result}</p>
    </div>
  );
}

function Walkthrough({ platform, appleApp }: { platform: PushPlatform; appleApp: boolean }) {
  const steps = GUIDE_STEPS[platform];
  const [index, setIndex] = useState(() => guideStep(platform, appleApp));
  const [replay, setReplay] = useState(0);
  const step = steps[index]!;
  const go = (next: number) => setIndex(guideStep(platform, appleApp, next));
  return (
    <div className="flex flex-col gap-2">
      <GuidePicture key={index + ":" + replay} scene={step.scene} />
      <div className="flex flex-wrap justify-center gap-1" role="group" aria-label="단계 선택">
        {steps.map(({ scene }, i) => (
          <Button type="button" key={scene} aria-label={`${i + 1}단계`} aria-current={i === index ? "step" : undefined}
            variant={i === index ? "default" : "ghost"} className="size-11 p-0 font-mono touch:min-h-11" onClick={() => go(i)}>
            {i + 1}
          </Button>
        ))}
      </div>
      {/* 같은 칸에 겹쳐서 가장 긴 설명만큼 확보한다. 글자 확대에도 잘리지 않는다. */}
      <span className="sr-only" role="status" aria-atomic="true">{steps.length}단계 중 {index + 1}단계. {step.text}</span>
      <div className="grid text-body" aria-hidden="true">
        {steps.map(({ scene, text }, i) => (
          <p key={scene} className={i === index ? "col-start-1 row-start-1" : "invisible col-start-1 row-start-1"}>
            {text}
          </p>
        ))}
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="secondary" className="h-11 flex-1" disabled={index === 0} onClick={() => go(index - 1)}>이전</Button>
        <Button type="button" variant="ghost" className="h-11 flex-1 motion-reduce:hidden" onClick={() => setReplay(n => n + 1)}>다시 보기</Button>
        <Button type="button" className="h-11 flex-1" disabled={index === steps.length - 1} onClick={() => go(index + 1)}>다음</Button>
      </div>
      <details>
        <summary className="min-h-11 cursor-pointer py-3 text-ui font-medium">글로 모두 보기</summary>
        <ol className="list-decimal space-y-2 pl-5 text-ui">
          {steps.map(({ scene, text }) => <li key={scene}>{text}</li>)}
        </ol>
      </details>
    </div>
  );
}

export function NotificationGuide({ blocked }: { blocked: boolean }) {
  const titleId = useId();
  const [device] = useState(readPushPlatform);
  const [platform, setPlatform] = useState(device);
  const inApp = readPushSupport() === "in-app";
  const appleApp = readAppleHomeScreenApp();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      {inApp && <OpenInBrowser platform={device} />}
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h3 className="text-body font-medium" id={titleId}>켜는 방법</h3>
        <div role="group" aria-label="기기 선택" className="flex gap-1">
          {(Object.keys(platforms) as PushPlatform[]).map(key => (
            <Button key={key} type="button" variant={platform === key ? "secondary" : "ghost"}
              aria-pressed={platform === key} className="h-11 px-2.5 text-ui" onClick={() => setPlatform(key)}>
              {platforms[key]}
            </Button>
          ))}
        </div>
      </div>
      <p className="text-ui text-secondary-foreground">
        {platform === "iphone" ? "iPhone·iPad는 홈 화면에 추가한 앱에서만 웹 알림을 받을 수 있습니다."
          : "앱 설치는 선택입니다. 브라우저에서도 알림을 받을 수 있습니다."}
      </p>
      {blocked && device === platform && <p className="text-ui font-medium">{blockedSteps[platform]} 포탈을 다시 엽니다.</p>}
      <Walkthrough key={platform} platform={platform} appleApp={appleApp} />
      {(!blocked || device !== platform) && (
        <p className="text-ui text-secondary-foreground">알림을 차단했다면 {blockedSteps[platform]} 포탈을 다시 엽니다.</p>
      )}
      <p className="text-ui text-secondary-foreground">
        켠 뒤에는 ‘테스트 알림 보내기’로 확인합니다. 오지 않으면 기기의 알림 설정과 방해 금지·집중 모드를 확인합니다.
        {platform === "computer" && " macOS나 Windows 알림 설정에서 브라우저 알림도 켭니다."}
      </p>
    </section>
  );
}
