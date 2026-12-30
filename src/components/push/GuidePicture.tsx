import type { GuideScene } from "./guide-steps";

const ink = "var(--color-primary)";
const paper = "var(--color-primary-foreground)";
const quiet = "var(--color-selected)";
const labels: Record<GuideScene, string> = {
  safari: "Safari 주소창에서 포탈 열기",
  chrome: "브라우저 주소창에서 포탈 열기",
  share: "네모 위로 화살표가 나오는 공유 버튼",
  home: "공유 메뉴 아래쪽의 홈 화면에 추가",
  add: "확인 화면 오른쪽 위의 추가 버튼",
  icon: "홈 화면에 생긴 Portal 아이콘",
  menu: "주소창 오른쪽의 세로 점 세 개",
  install: "Chrome 메뉴의 앱 설치 항목",
  allow: "알림 요청 창의 허용 버튼",
  desktop: "포탈의 알림 받기 버튼",
  permission: "주소창 밑 알림 요청 창의 허용 버튼",
};

function PortalIcon({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <svg x={x} y={y} width={size} height={size} viewBox="0 0 48 48">
      <rect width="48" height="48" rx="11" fill={ink} />
      <ellipse cx="24" cy="24.66" rx="18.24" ry="11.31" fill={paper} />
      <ellipse cx="24" cy="26.46" rx="12.64" ry="7.84" fill={ink} />
    </svg>
  );
}

function Target({ x, y, width, label }: { x: number; y: number; width: number; label: string }) {
  return (
    <g className="push-guide-press">
      <rect x={x} y={y} width={width} height="28" fill={ink} />
      <text x={x + width / 2} y={y + 19} fill={paper}>{label}</text>
    </g>
  );
}

/** 각 그림의 가장 진한 면이 누를 곳이다. 아이콘은 public/icon.svg의 윤곽을 양쪽 테마 색으로 그린다. */
export function GuidePicture({ scene }: { scene: GuideScene }) {
  const desktop = scene === "desktop" || scene === "permission";
  const address = scene === "safari" || scene === "chrome";
  const menu = scene === "home" || scene === "install";
  const width = desktop ? 270 : 162;
  return (
    <svg role="img" aria-label={labels[scene]} viewBox="-60 0 282 200" className="h-[clamp(9rem,22dvh,13rem)] w-full bg-panel" textAnchor="middle" fontSize="14" fontWeight="500" fill={ink}>
      <rect x={(162 - width) / 2} y="6" width={width} height="188" rx={desktop ? 3 : 13} fill={paper} stroke="var(--color-faint)" strokeWidth="1.5" />
      {scene === "icon" ? (
        <>
          {[14, 64, 114].map(x => <rect key={x} x={x} y="28" width="34" height="34" rx="8" fill={quiet} />)}
          <g className="push-guide-enter">
            <g className="push-guide-press">
              <PortalIcon x={14} y={87} size={34} />
              <text x="31" y="137">Portal</text>
            </g>
          </g>
        </>
      ) : scene === "add" ? (
        <>
          <Target x={100} y={17} width={50} label="추가" />
          <PortalIcon x={15} y={62} size={30} />
          <text x="76" y="82">Portal</text>
          <rect x="14" y="109" width="134" height="2" fill={quiet} />
          <text x="61" y="139" fontSize="12">웹 앱으로 열기</text>
          <rect x="113" y="125" width="33" height="18" rx="9" fill="var(--color-muted-foreground)" />
          <circle cx="137" cy="134" r="7" fill={paper} />
        </>
      ) : (
        <>
          <g fill={quiet}>
            <rect x="12" y="18" width={scene === "menu" ? 103 : 138} height="28" />
            <rect x="14" y="62" width="68" height="9" />
            <rect x="14" y="83" width="134" height="6" />
            <rect x="14" y="96" width="105" height="6" />
          </g>
          {address && <Target x={12} y={18} width={138} label="Portal" />}
          {scene === "menu" && <Target x={120} y={18} width={30} label="⋮" />}
          {scene === "share" && (
            <g className="push-guide-press">
              <rect x="61" y="143" width="40" height="40" fill={ink} />
              <path d="M81 151v16m-5-11 5-5 5 5m-11 5h-3v13h18v-13h-3" fill="none" stroke={paper} strokeWidth="2" strokeLinejoin="round" />
            </g>
          )}
          {menu && (
            <g className={scene === "home" ? "push-guide-enter" : "push-guide-drop"}>
              <rect x="6" y="51" width="150" height="130" fill="var(--color-row)" />
              <g className="push-guide-scroll">
                {[68, 92].map(y => <rect key={y} x="16" y={y} width="87" height="7" fill="var(--color-faint)" opacity=".45" />)}
                <Target x={12} y={117} width={138} label={scene === "home" ? "⊞  홈 화면에 추가" : "앱 설치"} />
              </g>
            </g>
          )}
          {scene === "desktop" && <Target x={36} y={121} width={90} label="알림 받기" />}
          {scene === "allow" && (
            <g className="push-guide-before-allow">
              <Target x={36} y={99} width={90} label="알림 받기" />
            </g>
          )}
          {(scene === "allow" || scene === "permission") && (
            <g className={scene === "allow" ? "push-guide-allow" : "push-guide-drop"}>
              <rect x="6" y="51" width="150" height="91" fill="var(--color-row)" />
              <text x="81" y="81">Portal 알림</text>
              <Target x={79} y={99} width={64} label="허용" />
            </g>
          )}
        </>
      )}
    </svg>
  );
}
