import type { PushPlatform } from "./push-client";

export const GUIDE_STEPS = {
  iphone: [
    { scene: "safari", text: "Safari에서 포탈을 엽니다. 다른 앱에서 열었다면 메뉴에서 ‘브라우저로 열기’를 고르거나 주소를 복사해 Safari에 붙여 넣습니다." },
    { scene: "share", text: "Safari에서 위쪽 화살표가 있는 공유 버튼을 누릅니다. 보이지 않으면 페이지 메뉴(⋯)에서 ‘공유’를 고릅니다." },
    { scene: "home", text: "공유 메뉴를 내려 ‘홈 화면에 추가’를 누릅니다. iPad에서는 ‘더 보기’를 먼저 누릅니다. 항목이 없으면 ‘동작 편집’에서 추가합니다." },
    { scene: "add", text: "‘웹 앱으로 열기’가 보이면 켭니다. 보통 오른쪽 위에 있는 ‘추가’를 누릅니다." },
    { scene: "icon", text: "홈 화면으로 돌아가 새로 생긴 Portal 아이콘을 누릅니다." },
    { scene: "allow", text: "Portal에 로그인합니다. 홈이나 계정 메뉴의 ‘알림 설정’에서 ‘알림 받기’를 누르고 ‘허용’을 고릅니다." },
  ],
  android: [
    { scene: "chrome", text: "Chrome이나 삼성 인터넷에서 포탈을 열고 로그인합니다." },
    { scene: "allow", text: "홈이나 계정 메뉴의 ‘알림 설정’에서 ‘알림 받기’를 누르고 ‘허용’을 고릅니다." },
    { scene: "menu", text: "앱 만들기(선택) · Chrome에서 주소창 옆 더 보기(⋮)를 누릅니다." },
    { scene: "install", text: "‘홈 화면에 추가’나 ‘앱 설치’를 누릅니다. ‘설치 및 바로가기 만들기’가 보이면 ‘설치’를 고릅니다." },
    { scene: "icon", text: "화면 안내에 따라 설치한 뒤 홈 화면이나 앱 목록에서 Portal 아이콘을 누릅니다." },
  ],
  computer: [
    { scene: "desktop", text: "홈이나 계정 메뉴의 ‘알림 설정’에서 ‘알림 받기’를 누릅니다." },
    { scene: "permission", text: "브라우저에서 알림을 보낼지 물으면 ‘허용’을 고릅니다. 창이 보이지 않으면 주소창 옆의 종 아이콘을 확인합니다." },
  ],
} as const;

export type GuideScene = (typeof GUIDE_STEPS)[PushPlatform][number]["scene"];

export function guideStep(platform: PushPlatform, appleApp: boolean, index?: number) {
  const last = GUIDE_STEPS[platform].length - 1;
  const start = platform === "iphone" && appleApp ? last : 0;
  return Math.min(last, Math.max(0, index ?? start));
}
