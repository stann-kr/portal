# 디자인 시스템

## 목적

포탈의 시각 언어와 상호작용 상태를 일관되게 유지하기 위한 구현 기준이다. 학생과 관리자가 장시간 읽고 기록하는 제품 특성에 맞춰 장식보다 정보 우선순위, 상태 피드백, 키보드 접근성을 우선한다.

## 설계 방향

터미널 패밀리 룩(캔버스 FamilyLook1217, 2026-12-17 정함)을 기본 방향으로 사용한다. 디자인 원본은 Claude Artifact Design 캔버스 "Stann Lumo 포탈 미니멀 리디자인"(링크는 `.docs/HANDOFF.md`)이며, 구현 화면은 해당 artboard와 1:1로 맞춘다. 색 값의 기준은 `src/app/globals.css`이고 이 문서의 표는 그 값을 옮겨 적은 것이다.

- 따뜻한 회색 바탕에 먹색 글자를 쓴다. 선 대신 틈과 바탕 톤(바탕·패널·줄·키)으로 나누고, 모서리는 0, 조각 그림자는 없다.
- 빨강(`highlight`)은 오늘·지금·현재 위치를 알리는 램프와 막대에만 쓴다. 선택 면은 `accent`(따뜻한 회색), 키보드 초점 링(`ring`)은 글자색이다. 주 버튼은 글자색 키다.
- hover는 줄무늬가 아니라 판(plate)별 바탕 톤 변화로 보이고, 누름 톤은 `@/components/ui/plate`의 `press-row`·`KEY_CLASS` 등을 쓴다.
- 줄 링크 옆에 형제 키를 두면 줄무늬와 누름 톤은 `li`가 갖는다. 링크가 가지면 키가 그 줄의 판 톤을 물려받지 못해 짝수 줄에서 묻힌다. 줄 위의 칩·배지는 `bg-muted` 대신 `bg-plate-key`를 쓴다.
- 구역 띠 아래의 줄·상태·키·안내 글은 띠 안 여백(14px)에 맞춘다. 색 상자 안에 색 상자를 또 두지 않고 면 없는 펼침(`TaskBriefToggle`)을 쓴다.
- 화면 제목 위에 필터나 메뉴와 같은 말을 되풀이하는 작은 글자를 두지 않는다. 설명은 제목 아래에 둔다.
- 일정·노트·디깅·Q&A·과제 같은 유형과 상태는 작은 점(6–8px)으로 구분하고 글자는 먹색을 유지한다.
- 지우기·오류(`destructive`)와 경고(`warning`)는 같은 호박색 계열이다. 완료(`success`)와 안내(`info`)는 초록·파랑 대신 글자색과 줄 톤으로 나타낸다. 이 색들은 의미 전달에만 사용한다.
- 학생과 관리자의 첫 화면은 다음 행동과 그 근거가 되는 시간·상태를 먼저 보여준다.
- 애니메이션은 hierarchy, feedback, state transition을 설명할 때만 사용한다.

## 작업 탭 막대

- 관리자와 학생이 같은 막대를 쓴다. 메뉴 목록 바로 아래에는 메뉴 줄과 같은 높이·글자의 보조 톤 한 줄 `+ 나란히 보기`를 두고, 접은 레일에서는 같은 아이콘과 `RailTooltip`으로 보인다. 본문이 61rem보다 좁으면 이름이 `+ 새 작업 탭`이다.
- 메뉴 줄 오른쪽 끝에 링크와 나란한 작은 키를 둔다. 넓으면 `Columns2`와 "○○ 옆에 열기", 좁으면 `Plus`와 "○○ 새 작업 탭으로 열기"다. 마우스 기기는 줄에 올리거나 초점이 들어올 때만 32px로 보이고 터치에서는 늘 44px로 보인다. 접은 레일과 지금 보는 메뉴에는 두지 않으며 숫자 배지는 키 왼쪽에 남는다. 펼친 사이드바에서는 지금 보는 메뉴도 그 키 자리만큼 비워 배지가 늘 같은 자리에 있다.
- 열린 작업이 두 개 이상일 때 48rem 이상에서 사이드바 오른쪽 본문 상단에 44px 높이의 작업 막대를 둔다. 탭 너비는 120–224px이며 긴 제목은 말줄임한다. 막대는 `bg-sidebar`, 선택 작업은 `bg-background`로 구분한다. 제목 선택은 `PRESS_ROW_CLASS`, 닫기는 `KEY_GHOST_CLASS`를 쓰고 사각 면과 키보드 초점 표시를 유지한다.
- 48rem 미만에서는 열린 작업이 두 개 이상일 때 기존 상단 막대에 작업 개수 버튼을 두고 아래 목록에서 선택·닫기한다. 목록 항목은 44px 이상이다. 데스크톱과 목록의 활성 버튼은 `aria-current`를 제공하고 화살표·Home/End는 초점, Enter/Space는 선택, Delete는 닫기에 쓴다.
- 나란히 보는 상대 탭은 `bg-panel`에 왼쪽·오른쪽을 표시한다. 고정 탭은 앞에 두고 닫기 키를 감춘다. 순서 이동과 분할 명령은 작업 메뉴에도 둔다. 0~1개일 때 위쪽 작업 행과 오프셋을 생략하고 작업 선택·고정·닫기는 기존 계정 메뉴에서 쓸 수 있다. 본문 실측이 61rem 이상이면 1rem 너비 손잡이 양쪽에 최소 30rem을 확보한다.
- 탭을 누른 채 5px 이동하면 반투명 탭 판이 포인터를 따라온다. 실제 배치가 달라지는 드롭 영역만 선과 둥근 모서리 없이 패널 톤으로 표시하고 고른 왼쪽·오른쪽 절반 또는 가운데 영역은 선택 면으로 구분한다. 놓을 수 없는 위치에는 이유를 한 줄로 표시한다. 분할 칸 제목은 상단 탭에 한 번 표시하며 활성 칸은 sticky 머리 위까지 선택 톤으로 표시한다. 탭 목록의 빈 영역에 '한 화면으로' 미리보기를 두고 해당 탭을 놓으면 분할 칸을 해제한다. 본문 61rem 미만에서는 막대 안 순서 이동을 허용한다.

## Token

Token은 `src/app/globals.css`의 Tailwind theme layer에 정의한다. 화면 구현에서는 아래 semantic 이름을 사용하고 임의 hex 또는 원색 utility를 추가하지 않는다. `cn()`은 `src/lib/utils.ts`에서 아래 글자·모서리·그림자 토큰을 tailwind-merge에 등록해 같은 종류끼리만 덮어쓴다. 새 토큰을 추가하면 그 목록도 갱신한다.

### Color

| 캔버스 이름 | Token | 라이트 | 다크 | 용도 |
|---|---|---|---|---|
| 바탕 | `background`, `canvas`, `surface`, `card` | #FCFBF7 | #0A0A0A | 앱 바탕·기본 면 |
| 떠 있는 면 | `surface-elevated` | #FCFBF7 | #171615 | 다크에서 메뉴·시트처럼 떠 있는 면 |
| 패널 | `sidebar`, `panel` | #F5F2EB | #171615 | 데스크톱 사이드바, 묶음 바탕 |
| 줄 | `row` | #EFEAE0 | #1C1B19 | 짝수 줄 바탕 |
| 채움 | `muted`, `secondary` | #EBE6DA | #201F1D | 보조 버튼·칩 키, 목록 행 구분선(`border-muted`), 세그먼트 바탕 |
| 선택 채움 | `selected` | #E2DCCD | #2A2926 | 사이드바 현재 메뉴, 아바타 |
| 선 | `border` | #DFDACB | #2A2926 | 꼭 필요한 구획선 |
| 입력 선 | `input` | #59554B | #8F8D88 | 입력칸 아래 2px 선 |
| 꺼진 스위치 | `switch-off` | #C9C3B4 | #3D3B37 | 켜기·끄기 스위치의 꺼진 바탕(켜짐은 `primary`) |
| 글자 | `foreground`, `primary`, `ring` | #1F1E1A | #EDEBE6 | 본문·제목, 주 버튼 키, 키보드 초점 링 |
| 주 버튼 글자 | `primary-foreground` | #FCFBF7 | #0A0A0A | 주 버튼 위 글자 |
| 글자 2 | `secondary-foreground` | #46433B | #B3B0AA | 보조 글자, 비활성 메뉴, 섹션 머리 |
| 글자 3 | `muted-foreground` | #59554B | #93918C | 날짜·메타·캡션. 읽는 글자는 글자 3까지만 쓴다 |
| 비활성·장식 | `faint` | #A8A294 | #55534E | 체크 테두리와 구분 기호에만 쓴다 |
| 빨강 | `highlight` / `highlight-foreground` | #C23B22 / #FCFBF7 | #F0574A / #0A0A0A | 오늘·지금·현재 위치 램프와 막대 |
| 선택 면 | `accent` / `accent-foreground` | #E4DDCC / #1F1E1A | #34312B / #EDEBE6 | 글 선택·형광펜·시점 칩과 그 위 글자 |
| 위험 | `destructive`, `destructive-muted`, `destructive-border` | #7F5200 · #F6ECD8 · #D8BF8A | #E0A040 · #271E10 · #5A4214 | 삭제·오류(호박색) |
| 경고 | `warning`, `warning-muted`, `warning-border` | #7F5200 · #F6ECD8 · #D8BF8A | #E0A040 · #271E10 · #5A4214 | 대기·주의(위험과 같은 호박색) |
| 완료 | `success`, `success-muted` | #1F1E1A · #EFEAE0 | #EDEBE6 · #1C1B19 | 완료 상태(글자색 + 줄 톤) |
| 정보 | `info`, `info-muted` | #1F1E1A · #EBE6DA | #EDEBE6 · #201F1D | 안내(글자색 + 채움 톤) |
| 시트 뒤 | `scrim` | rgb(31 30 26 / .32) | rgb(0 0 0 / .5) | 시트·서랍·대화상자 뒤 화면 |

판(plate)별 누름 톤(`--plate*-hi`·`--plate*-key`·`--plate*-key-hi`, utility `bg-plate-hi`·`bg-plate-key`·`bg-plate-key-hi`)은 바탕(0)·패널(1)·짝수 줄(2)·키 톤 띠(3)마다 줄 hover·키·키 hover 값을 따로 두어 서로 구별된다. 값과 대비 기준은 `globals.css`의 판 블록 주석을 따른다.

항목 유형 점(`event-*`, `item-*`): 레슨 #2D5BFF, 연습 #0E9384, 공연 #E8590C, 메모 일정 #4D7C0F, 노트 #8A8A93, 디깅 #7A5AF8, Q&A #CA8A04, 과제 #DD2590. 다크에서는 레슨 #7B95FF, 연습 #34C3B0, 공연 #F2884B, 메모 일정 #84CC16, 노트 #A1A1AA(HomeDark 보드)와 디깅 #A48BFA, Q&A #EAB308, 과제 #F472B6로 밝혀 어두운 면에서 3:1 이상을 낸다. 메모 일정과 노트는 색을 가른다(빨강은 오늘·지금, 호박색은 지우기·오류에 쓰이므로 올리브). 범례·필터의 "일정"은 종류별 네 점을 함께 보인다.

운영체제의 `prefers-color-scheme`에 따라 같은 semantic token의 dark 값이 적용되고, 계정 메뉴에서 라이트·다크를 고르면 `<html data-theme>`이 같은 값을 강제한다(어두운 token은 `globals.css`의 두 블록에 같은 값으로 둔다). 개별 section이 임의로 theme를 반전하지 않는다.

### Typography

라틴 글자·숫자는 Jost, 한글은 IBM Plex Sans KR(400·500·600)이고 시간·숫자는 tabular-nums다. IBM Plex Mono는 편집기 코드 블록에만 쓴다. `next/font/google`이 빌드 때 받아 자체 호스팅하고 `--font-sans`·`--font-mono`로 연결한다. 한국어 줄바꿈은 `word-break: keep-all`이다.

| 단계 | Utility | 크기/줄 | 굵기 |
|---|---|---|---|
| Display | `text-display tracking-display` | 28/36 | 600 |
| Title | `text-xl tracking-title` | 20/28 | 600 |
| Dialog | `text-dialog` | 17/24 | 600 |
| 목록 제목 | `text-md` | 15/22 | 400–500 |
| Body | `text-body` | 14/22 | 400 |
| Section·컨트롤 | `text-ui` | 13/20 | 600(섹션 머리, 글자 2) · 400–500(버튼) |
| Caption | `text-xs` | 12/16 | 400, 글자 3 |
| Mono | `font-mono text-xs` | 12/16 | 시간·날짜·BPM·개수 |
| 모바일 제목 | `text-mobile-title` | 22/30 | 600 |
| 인증·학생 상세 제목 | `text-2xl` | 24/32 | 600 |
| 문서 본문 | `text-base leading-7` | 16/28 | 400 |

문서 본문의 문단 사이는 0이고(빈 줄로 띄운다), 제목 바로 다음 문단만 0.375em 띄운다. 편집 화면과 읽기 화면이 같다.

글자 크기는 위 단계만 쓴다. 읽는 글자는 12px 이상이고 배지 숫자만 11px을 쓴다. Tailwind 기본 `text-sm`과 임의 크기는 `check:ui`가 거부한다(공개 소개 화면·노트 문서 제목 예외).

모바일 본문은 15/24(`text-md leading-6`), 보조 13/20, 입력 글자는 16px(확대 방지)이다.

### Shape

모든 radius token은 0이다(2026-12-17 정함). 둥근 모양(`rounded-full`)은 아바타와 개수 점처럼 모양 자체가 의미를 가질 때만 쓰고, 종류·상태 점은 6px 네모다.

### Elevation

- 기본 면은 선 또는 여백으로 구분하고 그림자를 쓰지 않는다. 떠 있는 창만 그림자를 쓴다.
- 메뉴·드롭다운 `shadow-floating`, 대화상자 `shadow-overlay`(0 12px 32px / 12%), 아래 시트 `shadow-sheet`, 메뉴 서랍 `shadow-drawer`, 세그먼트 선택 칸 `shadow-segment`.

### 화면 틀과 간격

화면 본문의 여백·폭·제목·돌아가기는 `ui/page-frame.tsx`의 `PageFrame`·`PageHeader`·`BackLink`만 정의한다. 화면이 여백 문자열을 다시 쓰면 `check:ui`가 거부한다(예외: 가이드 읽기 틀).

| 항목 | 기준 |
|---|---|
| 본문 폭 | 표·업무 `wide` 1080, 읽는 목록 `list` 880, 문서·글쓰기 `doc` 760, 짧은 입력 `form` 560 |
| 제목 위치(넓은 화면) | 위에서 56px, 돌아가기가 있으면 약 80px. 학생 상세는 40px, 캘린더는 표를 넓게 쓰는 도구 화면이라 32px·24/32 |
| 좁은 화면 제목 | 위쪽 막대가 보인다. 본문 h1은 화면 읽기용으로 남기고, 막대와 다른 말(문서 제목·인사말·질문형 제목)일 때만 보인다 |
| 돌아가기 | `‹ 갈 곳 이름`("과제", "커뮤니티"). 제목을 되풀이하는 위치 줄은 두지 않는다(노트 문서 위쪽 막대 제외) |
| 구역 사이 | 넓은 화면 28px, 좁은 화면 20px. 구역 띠와 첫 줄 사이는 0 |
| 띠 아래 글·라벨·빈 화면 | 왼쪽 14px(띠 글자와 같은 기준선) |
| 고르기 줄 | 왼쪽에 무엇을 볼지(학생·날짜), 오른쪽에 숫자나 검색(`LIST_FILTER_BAR_CLASS`) |

목록의 모든 줄은 내용 길이와 관계없이 같은 구조다. 이름이 길어도 주 행동은 오른쪽 같은 자리에 두고 글자를 줄인다. 날짜·대기 시간처럼 잘리면 안 되는 값은 제목과 나누어 `shrink-0`으로 둔다. 메타 구분은 " · " 하나만 쓴다. 목록 날짜는 기준일에서 183일 넘게 떨어진 다른 해에만 연도를 붙인다(`shouldOmitKstYear`). 낼 과제는 마감 지난 것부터 끝난 과제보다 먼저 두고, 한 목록에서 주 버튼은 첫 할 일 하나만 쓴다. 긴 지난 기록(지난 레슨·플레이리스트)은 3개만 보이고 펼친다. 관리자 목록의 지난 줄(과제·디깅·메모)은 30줄을 보이고 목록 끝의 `PastMoreLink`("지난 과제 30개 더 보기 · 남은 120")로 30줄씩 펼친다. 펼친 수는 주소 `?past=`에 두고 스크롤은 그대로 둔다. 구역 띠의 숫자는 보이는 줄 수가 아니라 전체 수다. 상한에서 잘린 목록은 실제로 잘렸을 때만 끝에 `TruncatedNote` 한 줄로 알린다.

### Shell

- 넓은 화면(≥768px): 240px 사이드바(`sidebar` 면, 오른쪽 1px 선, 위아래 16·좌우 12 여백, 묶음 간격 24)와 64px 아이콘 레일 전환(`메뉴 접기`·`메뉴 펼치기`, `portal-nav-rail` 쿠키). 펼친 상태는 로고 24px, 메뉴 행 32px·r6·14px, 현재 메뉴 `selected` 면+먹색 500, 나머지 글자 2, 아래 계정 줄(위 1px 선, 28px 아바타, 이름 13/500, 역할 12, … 계정 메뉴). 접힌 아이콘 레일은 로고·토글·만들기(`+`)·메뉴 아이콘·계정 모두 44×44 누름 영역과 `sr-only` 이름·`Esc`로 닫히는 툴팁을 유지한다. 공유 변수 `--app-sidebar-width`가 미니 플레이어와 하단 수업 라이브 막대의 왼쪽 시작점을 함께 맞춘다.
- 좁은 화면: 52px 위쪽 막대(아래 `border-muted` 선, 44×44 버튼). 왼쪽은 메뉴 또는 뒤로, 가운데 제목, 오른쪽은 화면의 주 행동이다. 기본값은 `resolveMobileTopBar`가 주소에서 정하고 화면은 `MobileTopBar`로 덮어쓴다. 메뉴 서랍은 왼쪽에서 열리는 280px, 메뉴 행 44px·r8·15px, 현재 메뉴 `muted` 면.
- 학생 시선 띠(2026-12-29): 관리자가 학생 시선으로 보는 탭의 맨 위에 고정한다. 글자색 바탕에 바탕색 글자, 높이는 넓은 화면 44px·좁은 화면 52px + 안전 영역이다. 왼쪽은 `<이름> 시선`과 상태 한 줄(`보기만 됩니다`, 저장이 거절되면 4초 동안 이유), 오른쪽은 `학생 바꾸기`(선)와 `관리자로 돌아가기`(채움)다. 띠 높이 `--student-view-band`가 `--app-topbar-height`에 더해지므로 위에 붙거나 화면 높이를 쓰는 요소는 이 변수를 쓴다. 이 탭의 작성 칸은 `StudentViewLock`·`StudentViewWriteShape`로 모양만 남기고 끄며 이유를 한 줄 보인다.
- 대화상자는 좁은 화면에서 아래 시트(위 모서리 16, 손잡이 36×4, 뒤 화면 32% 어둡게, 홈 표시줄 위 34), 넓은 화면에서 가운데 r10 패널이다. 모든 대화상자 오른쪽 위에 32px X 닫기(`닫기`)를 두고, 본문의 취소·닫기 버튼도 유지한다(터치에는 Esc가 없다).
- 인증 화면(로그인·가입·새 비밀번호, `(auth)/layout.tsx`)은 카드 없는 360px 가운데 열에 SL 로고(36·좁은 화면 32)와 24/32 제목, 40px 입력·버튼을 쓴다.

### Motion과 layer

- 지속 시간: fast 120ms, standard 200ms, slow 280ms
- easing: `--ease-studio`
- layer: base, sticky, overlay, dropdown, toast 순서. 메뉴·선택 창은 시트·서랍·대화상자 안에서도 열리므로 overlay 위에 둔다
- transform과 opacity만 전환 대상으로 사용한다.
- `prefers-reduced-motion: reduce`에서는 애니메이션과 부드러운 스크롤을 즉시 전환으로 줄인다.
- 공통 overlay는 `components/ui/overlay-motion.css`의 Radix `data-state` 진입·퇴장 스타일을 사용한다. 메뉴는 trigger를 기준으로 열리고, 다음 dialog는 메뉴의 focus scope가 종료된 뒤 열린다.

## 상태 Registry

`src/lib/portal-status.ts`는 사용자 label, semantic tone, icon key를 함께 관리한다.

| Key | Label | Tone |
|---|---|---|
| `qnaOpen` | 답변 대기 | warning |
| `qnaAnswered` | 답변 완료 | success |
| `qnaClosed` | 종료 | neutral |
| `feedbackWaiting` | 피드백 대기 | warning |
| `feedbackReady` | 피드백 도착 | info |
| `lessonUpcoming` | 예정 | info |
| `complete` | 완료 | success |

상태를 추가할 때 label과 색을 화면마다 별도로 만들지 않는다. registry와 관련 테스트를 먼저 갱신한다.

## 공통 Component

| Component | 책임 |
|---|---|
| `Button` | variant, size, focus, disabled, active feedback |
| `Input` | label과 조합되는 입력 surface, focus, disabled |
| `FIELD_SURFACE_CLASS`·`FIELD_BOX_CLASS`·`Textarea`·`NativeSelect` | 입력 표면(채운 바탕 + 아래 2px 선)·초점 링·날짜 :focus 보정·터치 16px·틀린 칸 표시의 단일 정의(`ui/input.tsx`). 다른 칸은 크기만 `cn`으로 더하고 표면 문자열을 다시 쓰지 않는다(check:ui). `NativeSelect`는 화살표와 오른쪽 여백도 정하므로 쓰는 곳은 높이·폭·왼쪽 여백만 정한다 |
| `AppSidebar`·`MobileTopBar` | 240px↔64px 아이콘 레일 접기가 되는 사이드바(`portal-nav-rail`, `RailTooltip`), 좁은 화면 52px 위쪽 막대(주소 기본값 `resolveMobileTopBar`, 화면이 제목·뒤로·행동을 덮어쓰고 `action: null`로 숨김)와 280px 메뉴 서랍 |
| `PanelToggle`·`LessonToolsButton` | 왼쪽 메뉴(`메뉴 접기`/`메뉴 펼치기`)와 오른쪽 수업 도구(`수업 도구 접기`)의 공통 토글 버튼(`KEY_GHOST_CLASS`, `aria-expanded`·`aria-controls`), 노트 머리줄 상시 `수업 도구` 키(잠금 아이콘, 접힘 시 `타이머 실행 중`·`메모 저장 실패`만 표시) |
| `PortalShell` | 역할별 section 상태, URL·section별 스크롤 복원, viewport 안의 공통 content frame |
| `CalendarSection` | 캘린더 머리(제목·"월·주·일별·전체" 세그먼트·새로 만들기/레슨 예약), 보기 기억(계정별, 없으면 좁은 화면 일별·넓은 화면 달력), 주소 `create=today|lesson`으로 빠른 만들기·레슨 예약 열기 뒤 값 지우기, 과제 보기 연결(커리큘럼 보기는 숨김 스위치) |
| `UnifiedCalendar` | 이전·오늘·다음과 기간 제목, 타입 필터, KST 벽시계 칸(UTC 모드), 월(오늘 원)·주(48px 시간 칸·현재 시각 선·옅은 유형 면 블록) 보기, 권한 있는 일정·레슨·노트 끌어 옮기기와 저장 전 반영·실패 원위치·되돌리기, 잠긴 항목 끌기 시 이유 안내, 칸 클릭·끌어 선택·터치 탭으로 빠른 만들기. 월·주·일별은 선택 날짜를 공유하고, 좁은 월은 `MobileMonthView`로 점·개수와 선택 날짜 목록을 보인다 |
| `CalendarQuickCreate` | 캘린더·일별·전체 보기가 공유하는 빠른 만들기 창. 넓은 화면은 다른 날짜를 고를 수 있는 300px 창, 모바일은 배경을 비활성화하고 초점을 가두는 아래 시트. 회전해도 입력한 제목·시각·종류를 유지한다. 라디오 키보드 규칙, Esc 닫기, 제목이 있으면 바깥 클릭에도 유지 |
| `CalendarEventChip`·`CalendarAgendaRow` | 유형 점·Mono 시각·제목의 캘린더 칩(r4)과 일별·모바일 목록 행 |
| `DailyListView`·`AllItemsView` | 날짜별 목록(오늘·내일·어제 표시, 하루 안 종일→시간순, 날짜 머리 오른쪽 추가)과 유형 칩·검색·정렬이 있는 전체 항목 표(좁은 화면은 두 줄 목록). 유형 필터는 일별에도 적용된다 |
| `NotesDatabase` | 노트 목록의 표/목록 전환(계정별 기억), 열 머리 정렬(aria-sort), 서버 본문 검색, 맨 아래 빠른 새 노트 행, 좁은 화면 두 줄 목록 |
| `StatusBadge` | registry 기반 상태를 점 + 이름으로 표시(대기=Q&A 노란 점, 완료·도착·예정=글자색 점, 종료=비활성). 면 있는 칩이 아니다 |
| `UnifiedItemTypeBadge` | 통합 기록의 일정·노트·디깅·Q&A·과제 type icon·label |
| `UnifiedItemSpaceBadge` | 통합 기록의 학생 스페이스·포탈 출처 label과 접근성 문맥 |
| `UnifiedItemDetailPanel`·`SlidePanel`·`SlidePanelDock` | 캘린더·일별·전체 보기의 공통 상세 패널. 1280px 이상은 캘린더 옆에 붙는 비모달 `<aside>`(440–520, 왼쪽 선, 52px 머리에 저장 상태·크게 보기·닫기, 날짜·작성자·수정 속성 줄), 그보다 좁으면 오른쪽 서랍, 좁은 화면은 시트. 변경 중 닫힘 잠금, 열면 패널로·닫으면 연 칩으로 초점. 노트는 수정 권한이 있으면 `NoteEditorForm`으로 바로 편집 |
| `CalendarEventFields` | 일정 생성 dialog와 상세 수정 form이 공유하는 유형·제목·시간·메모 입력 |
| `CalendarEventActions` | 학생 본인 포탈 일정의 상세 패널 수정과 취소 우선 2단계 삭제 |
| `LessonScheduleDialog` | 관리자 일정의 레슨 예약(머리 버튼·칸 선택·위쪽 막대 +). 시작 시각을 다음 정시로 채운다 |
| `ConfirmPanel`·`useConfirmAction` | 휴지통 이동·영구 삭제·이력 복원·댓글/피드백/모듈/레슨/트랙/컬럼/채널 삭제 등 되돌리기 어려운 동작의 공통 취소 우선 2단계 확인. hook이 확인 대상과 연 버튼으로의 초점 복귀를, 패널이 열릴 때 취소 초점·Esc 취소·확인 뒤 진행 문구·작업 종료 시 닫힘을 소유한다. 실패 안내는 호출 화면의 기존 오류 영역이 맡는다. 삭제·만료처럼 되돌릴 수 없으면 destructive, 이력이 남는 버전 복원은 neutral 톤을 쓴다 |
| `LessonActions` | 관리자 레슨 상세의 시간 변경과 취소 우선 2단계 삭제 |
| `AssignmentDeleteAction` | 피드백 전 학생 본인 제출의 취소 우선 2단계 삭제(과제 상세 아래, 좁은 화면은 더 보기 메뉴에서도 열림), 거부 사유를 확인 영역 안에서 표시 |
| `ExternalCalendarConnection` | 주소로 제공자를 판별하는 공개 레슨 캘린더 연결·교체·해제, 거부된 주소 유지와 live status |
| `PrivateNoteList` | 저장 HTML을 직접 렌더하지 않는 노트 메타데이터·평문 미리보기·열기 링크 목록 |
| `NoteFullForm`·`NoteDocEditor`·`NoteDocumentChrome` | 노트 새로 쓰기·문서 편집 화면의 공통 틀(위치 줄·저장 상태·변경 이력·더 보기, 날짜·작성자·수정 속성 줄). 날짜는 글자로 보이고 누르면 native 날짜 선택(`NoteDateField`) |
| `PageFrame`·`PageHeader`·`BackLink` | 화면 본문의 여백·폭, 제목·짧은 값·설명·조작, 돌아가기(저장 중 이동 막기 포함)의 단일 정의(`ui/page-frame.tsx`) |
| `SectionHeader` | section 제목(13/20 글자 2)·Mono 개수(`count`)·설명·단일 보조 action |
| `EmptyState` | 비어 있는 이유와 가능한 다음 행동(States 보드), 제목 단계 `titleAs` |
| `FullEditor` | rich text·Markdown 작성, block command, inline 삽입, keyboard save 경계. `variant`(boxed·page·bare)와 `toolbar`(full·compact·none): 노트 문서는 고정 도구 줄 없이 선택 서식 메뉴와 `/` 메뉴, 좁은 화면 편집 중 아래 서식 줄. bare는 마크다운 전환·이미지 상태·⌘S 안내를 상위 화면의 도구 자리로 보낸다(Q&A·댓글 입력 막대) |
| `BlockCommandMenu` | `/` 검색과 keyboard로 실행하는 block 삽입 목록 |
| `EditorInsertPanel` | 링크·이미지·YouTube URL을 검증하고 selection에 삽입하는 panel |
| `DraftStatus` | 로컬·계정 초안 저장 상태, 복구본과 다중 기기 충돌의 명시적 선택. `staleDropped`면 평소 문구 자리에 정보 아이콘과 "다른 기기에서 고친 내용이 있습니다. 이 기기에 남아 있던 이전 작성 내용은 지웠습니다."(`text-xs`, 보조 글자색)를 보인다 |
| `LazyLoadFailed` | 따로 내려받는 화면 조각의 내려받기 실패 안내. 한 줄(위험 색 `AlertTriangle`+문구, outline "다시 시도") 또는 `minHeight`를 준 상자(불러오는 중 자리와 같은 높이, 설명 한 줄 추가). `role="alert"` |
| `LocalDraftManager` | 현재 계정의 기기 초안 목록, 안전한 미리보기와 문서별·전체 2단계 폐기 |
| `AccountMenu` | 사이드바·메뉴 서랍 계정 줄의 … 메뉴. 메뉴 focus scope가 끝난 뒤 초안·비밀번호·계정 삭제 대화상자를 열고, 로그아웃은 `useLogoutSubmit`을 쓴다 |
| `useLogoutSubmit`·`LogoutTextButton` | 로그아웃 form의 제출. 첫 제출을 멈추고 이 계정의 서버 초안 폐기 요청만 최대 3초 보낸 뒤(실패·오프라인이어도 계속) 로컬 초안을 지우고 세션을 끝낸다. 글자형 버튼은 그동안 비활성 |
| `PasswordChangeControl` | 계정 메뉴의 본인 비밀번호 변경 dialog. 거부된 필드로 초점과 `aria-invalid`를 옮기고 성공 화면에는 입력값을 남기지 않으며 다음 행동 버튼으로 초점을 옮긴다. 같은 `PasswordChangeForm`의 `required` variant가 임시 비밀번호 로그인 뒤 `/account/password` 화면을 맡고, 저장되면 결과 버튼 없이 바로 포탈로 이동한다 |
| `StudentPasswordResetControl` | 관리자 학생 상세 계정 구역(가입·캘린더 구독 줄 아래)의 임시 비밀번호 발급. 항상 취소 우선 확인을 거치고 원문은 발급 직후 한 번만 복사 버튼과 함께 보이며, 학생이 아직 바꾸지 않은 상태만 다시 알린다 |
| `StudentInviteControl` | 가입 전 학생의 가입 링크 재발급. 쓸 수 있는 링크가 남아 있으면 취소 우선 확인을 거치고, 만료된 링크는 바로 다시 발급한다 |
| `OneTimeSecret` | 발급 직후 한 번만 보이는 임시 비밀번호·가입 링크 표시와 복사. 자동 복사가 막히면 값을 직접 선택하라고 안내한다 |
| `InviteSignup` | `/invite`의 가입 화면. 링크 확인 중·사용 불가(잘못됨·만료·시도 한도)·비밀번호 설정 상태를 구분하고, 상태가 바뀌면 제목으로 초점을 옮긴다 |
| `CreationConflictActions` | 같은 생성 초안의 payload 충돌에서 기존 문서 열기와 별도 문서 분리 선택 |
| `RichTextContent` | 저장된 rich text의 공통 typography·embed 렌더 경계 |
| `DocumentRecordFrame` | 노트·Q&A·게시물의 변경 이력과 휴지통 6화면 공통 틀(NoteHistory·NotesTrash 보드) |
| `DiggingTabs` | 디깅의 `트랙 \| 아티스트 \| 레이블` 하위 구역 전환. `ui/tabs` 글자 키(좁은 화면 세 칸 균등·44px, 넓은 화면 왼쪽 정렬), 이름 옆 개수, 좌우·Home·End. 숨은 탭에 저장하지 못한 입력이 있으면 네모 표시(sr-only 문구). 좁은 화면 위쪽 막대 +는 지금 탭의 추가. 상위 탭이 있는 화면에서도 같은 모양 |
| `DiggingBoard` | 날짜별 트랙 표(넓은 화면)와 카드 목록(좁은 화면: 제목과 조작, 아티스트와 링크, 선호도와 별점, 감상평 순이며 이름표 대신 placeholder), 바뀐 칸만 저장, 한 줄 프롬프트로 여는 인라인 추가, 컬럼 관리·기간 필터, 읽기 전용 모드(관리자, 별점 `role="img"`). `heading`(화면 h1·설명), `mobileTopBar`(위쪽 막대 트랙 추가), `mobileBack`(다른 화면에서 열었을 때 뒤로) |
| `StarRating`·`CamelotPicker` | 1–5점 radio 묶음(같은 별 다시 누르면 지움, 채운 별은 글자색 면·빈 별은 윤곽만)과 카멜롯 키 선택. 별점 `size` sm(표 칸)·md(대화상자, 좁은 화면 누르는 곳 44×44)·touch(카드 44×44), 키 선택 `variant` |
| `GuideFigureViewer` | 가이드 장비 그림. 기종 탭(좌우·Home·End), 그림 위 번호 버튼, 누른 번호의 설명 칸과 이전·다음, 곁의 번호 표. 세로 그림은 넓은 화면에서 그림 왼쪽 고정·표 오른쪽, 가로 그림은 위에 고정·표 아래. 표의 줄을 눌러도 같은 번호가 골라진다. 그림 판은 다크에서도 흰 면. 좁을 때는 44px 번호 줄을 병행하고, 세로 그림의 표 행을 누르면 그 자리에서 위치를 확인한다. 번호표는 이름 아래 설명을 두고 넓은 비교표는 첫 열을 고정해 좌우로 읽는다 |
| `GuideToolHost` | 가이드 "직접 해 보기" 자리. 제목 → 과제 목록(해 보면 채운 체크) → 도구. 레슨 보기는 바로 펼치고 문서 보기는 보조 버튼으로 펼친다. 과제 목록은 여기서만 보이고 도구 안에 되풀이하지 않는다. 본문이 지정한 실습만 보인다. 해당 소제목이 하나면 과제와 설명을 왕복한다. 조작 안내·결과와 새로 해 본 과제 알림은 도구 곁에 둔다 |
| `GuideReader` | 좁은 화면은 현재 쪽 이름으로 목차를 여닫는다. 보기 전환은 읽던 블록을 유지하고 단계 이동은 현재 탭을 드러낸다. 선택한 글의 질문·담기는 보기 전환 자리에 나타난다. 긴 글은 문서 스크롤을 유지한다 |
| `GuideLessonFold` | 레슨 보기에서 접는 소제목(줄 톤, 44px 이상). 안의 문단으로 이동하면 저절로 펼친다 |
| `VideoPlayer`·`OriginalLink` | 과제 미디어 재생(구간 이동 요청)과 원본 새 창 열기 링크 |
| `AssignmentView`·`CurriculumView` | 과제 목록(행 = 상세 링크)과 커리큘럼 진도(주차 단위 완료, 현재 숨김), `pageHeader`로 화면 제목·여백을 직접 그린다 |
| `ThreadList` | Q&A 목록. `variant="tabs"`(Q&A 화면 상태 탭)·`"chips"`(관리자 학생 상세) |
| `AnnouncementList` | 공지 목록. 고정 공지는 본문 미리보기 + 상세 보기, 나머지는 한 줄 링크(`layout`) |
| `CommunityPostRow`·`ui/choice-group` `ChoiceGroup`·`ui/mobile-more-menu` `MobileMoreMenu` | 게시물 목록 행, 화살표·Home·End로 움직이는 라디오 칩 그룹, 좁은 화면 위쪽 막대 … 메뉴 |
| `useQnaThreadLifecycle` | Q&A 질문의 종료·다시 열기·휴지통 이동과 확인 상태, 끝난 뒤 초점(`fallbackFocusRef`) |
| `note-display.ts` | 노트 목록·이력·휴지통이 같이 쓰는 날짜·작성자·기한 표기(휴지통 기한은 날짜만) |

공통 component를 우회해 같은 패턴을 다시 만들지 않는다. 의미나 책임이 다른 경우에는 억지로 variant에 합치지 않는다.

## 문서 작성 상호작용

- 에디터 placeholder에 노출한 command는 실제 keyboard 동작과 일치해야 한다.
- 제목·본문·첨부 등 문서를 구성하는 값은 하나의 draft payload로 저장하고 작성자·문서 ID로 격리한다.
- 각 작성 흐름은 canonical보다 먼저 raw 내용에 결합된 불변 shadow를 기록하고, 다음 안전본이 기록된 뒤 이전 자기 shadow를 정리한다. 다른 흐름과 충돌하면 현재 입력, 선택 복구본과 밀려난 canonical을 각각 보존한다.
- draft 저장 상태와 복원 여부를 에디터 아래에 보인다. 충돌 복구본은 전체 저장 시각, 길이가 제한된 제목·본문 미리보기, 현재 화면본 여부로 식별하고 사용자가 복원하거나 2단계 확인 뒤 삭제할 수 있게 한다. 저장소 오류가 나면 제출 잠금 여부와 모순되지 않는 복구 행동을 안내한다.
- 계정 초안은 사용자·문서별 최신본 하나를 30일 보존하고 이 기기 상태와 별도 줄로 표시한다. 오프라인 저장 의도는 연결 복구 뒤 같은 operation으로 재시도하며, 대기·동기화·성공은 live status, 오류는 복구 행동이 있는 alert로 알린다.
- 다른 기기 작성본과 현재 입력이 다르면 자동 병합하거나 덮어쓰지 않는다. 두 작성본의 안전한 평문 미리보기와 저장 기기를 구분하고, 계정 작성본 사용 또는 내 초안으로 계속을 native button으로 명시 선택하게 한다. 선택 전 추가 입력은 로컬에만 보존하고 서버 전송을 잠근다. 계정 원문 복사와 서버본 삭제를 제공하며 삭제는 취소에 먼저 focus하는 2단계 확인을 거친다.
- 계정 … 메뉴의 "이 기기의 초안"에서 현재 계정의 기기 초안을 문서별로 확인하고 하나씩 또는 전체를 2단계 확인 뒤 폐기할 수 있게 한다. 이 목록은 제출 tombstone이 숨긴 ghost를 다시 노출하지 않으며, 미래·손상 표현은 내용을 잘못 해석하지 않고 폐기 가능 상태로만 표시한다.
- 로그아웃은 해당 계정의 서버 초안 폐기 요청만 먼저 보내고(최대 3초), 로컬 canonical·recovery·future·legacy·marker·서버 queue와 메모리 pending을 지운 뒤 세션을 종료한다. 계정 전환 뒤 dashboard 진입에서는 현재 계정과 다른 owner namespace를 다시 정리한다.
- 제출 완료 tombstone은 문서·내용 서명별 entry를 복구본과 같은 30일 동안 개수 제한 없이 보존한다. 지연된 탭이 여러 번의 연속 제출 전 초안을 되살리지 않게 하되, 각 제출 뒤 새로 작성한 같은 내용은 지우지 않는다.
- 생성 form은 작업 nonce를 draft payload와 함께 저장하고 submit 직전에 같은 snapshot을 flush한다. 동일 작업의 다른 payload가 먼저 처리된 경우 현재 초안을 지우지 않고 기존 문서 열기 또는 별도 문서 분리를 명시적으로 선택하게 한다.
- 저장공간 오류가 재시도 뒤에도 계속되면 작성 흐름별 메모리 안전본을 유지하고 페이지 이탈 전에 경고한다. 저장소가 회복되면 더 최신인 안전본만 이어 쓰고 나머지는 복구 목록으로 옮긴다. 현재 입력이 없어도 page hide·flush에서 남은 안전본의 영속화를 다시 시도하며, 제출 완료 신호와 page-session cutoff는 열린 탭·재진입에 함께 적용한다. durable tombstone과 cutoff 정리가 확인되기 전에는 이탈 경고를 유지한다.
- `Cmd/Ctrl+S`는 브라우저 저장 dialog 대신 현재 form의 저장 의미를 실행한다. 새 게시물·Q&A 질문·답변에서는 로컬 초안만 즉시 저장하며 게시·등록은 명시적인 버튼으로 분리한다. 노트 저장과 기존 문서 편집에서는 검증을 거친 서버 저장을 실행한다.
- 저장 단축키는 editor뿐 아니라 같은 문서 form의 제목·날짜·첨부 입력에서도 동작해야 한다. 삽입 panel 안에서는 주소 적용과 문서 저장을 분리하고 Enter가 상위 form을 제출하지 않게 한다.
- editor는 매 입력마다 전체 HTML을 만들지 않는다. 입력 시 최신 reader를 draft pending에 연결하고, 화면 표시·초안 flush·submit 경계에서 revision당 한 번만 직렬화한다. 입력이 계속돼 trailing 저장이 미뤄져도 첫 pending 뒤 최대 5초에는 최신 snapshot을 checkpoint한다.
- slash command는 커서 앞의 제한된 검색어 범위만 읽어 긴 단일 문단에서도 입력 transaction 비용이 문단 전체 길이에 비례하지 않게 한다.
- draft hydration 전에는 form 입력을 비활성화해 초기 사용자 입력이 복원값으로 덮이지 않게 한다. 종료된 Q&A도 미전송 초안이 있으면 읽기 전용 상태로 본문과 복구 행동에 접근할 수 있어야 한다.
- 현재 앱이 해석할 수 없는 미래 version의 canonical draft는 수정·삭제하지 않는다. 현재 화면의 새 입력은 별도 복구본으로 격리하고, 최신 앱으로 다시 열기 전까지 서버 제출을 막는다.
- 첨부 업로드·제출 중에는 제목·분류·첨부 입력, editor command, inline menu, 삽입 panel, 저장 단축키, 상위 링크·취소 control과 panel 닫기가 내용을 바꾸거나 작업 화면을 해제하지 않아야 한다.
- 저장된 본문의 heading, list, task, quote, code, table, link, image와 허용된 embed는 편집 화면과 읽기 화면에서 같은 hierarchy를 유지한다.
- 편집 저장은 선행 변경을 조용히 덮지 않는다. 충돌을 감지하면 로컬 draft를 보존하고 서버 최신본 사용 또는 현재 초안 계속을 명시적으로 선택하게 한다.
- 문서 상세에서 변경 이력과 휴지통 이동은 현재 version을 기준으로 실행한다. 휴지통 문서는 읽기 전용으로 표시하고 기본 작성 control을 숨기거나 비활성화하며, 복원과 이력 조회를 다음 행동으로 제공한다.
- 영구 삭제는 관리자에게만 30일 만료 시각과 함께 노출하고 명시적인 확인을 요구한다. 이력 복원·휴지통 복원·영구 삭제의 성공 또는 충돌은 해당 control 가까이에서 live status나 alert로 알린다.

## 접근성

- 화면을 렌더하는 route는 page 또는 segment layout의 `metadata`로 고유한 제목을 둔다. 브라우저 탭과 보조기기가 화면을 구분하며 `npm run check:ui`가 누락을 거부한다.
- native button, link, input을 우선한다.
- icon-only button은 `aria-label` 또는 보이는 label을 가진다.
- portal navigation의 현재 section은 `aria-current="page"`로 전달한다.
- 모든 form control은 placeholder가 아닌 별도 label을 가진다.
- 오류는 문제가 발생한 영역 안에서 설명하고, 일시적 상태 변화는 live region으로 알린다.
- 클릭 가능한 행은 Tab과 Enter 또는 Space로 동작해야 한다.
- 통합 기록 행의 accessible name은 제목·유형·시각과 필요한 경우 학생 스페이스·외부 출처를 함께 읽는다. 좁은 화면에서는 배지와 시각을 제목 아래 줄로 내려 제목을 보존한다.
- 토글 버튼은 상태를 `aria-pressed`로 전달하고 이름에는 행동이 아니라 대상(예: "비트 매칭 완료")을 쓴다.
- 로그인 전 공유 기기 정리는 ‘이전 초안 확인’으로 시작한다. 건수와 복구 불가 안내 뒤에는 취소에 먼저 초점을 두고, Esc나 취소로 확인을 연 버튼에 복귀한다.
- focus indicator를 제거하지 않으며 foreground와 focus ring은 배경에 충분한 대비를 유지한다.

## 반응형

- 768px 미만은 모바일 artboard(390), 이상은 데스크톱 artboard(1440)의 모양이다. 다단 콘텐츠는 한 열로 접고, 좌우 여백 20, 목록 행 48 이상, 누르는 곳 44×44 이상, 입력 글자 16px이다.
- 데스크톱 본문은 보드 여백(`56px clamp(20px, 4.5vw, 64px) 80px`)과 보드별 최대 폭을 따른다.
- 768px 셸 분기와 240px↔64px 사이드바(`--app-sidebar-width`)를 유지한다. 열과 표를 나누는 폭은 여백을 뺀 본문 안쪽에서 `@container`로 판단한다.
  - 미디어 제출 상세는 720px부터 두 열과 플레이어 고정을 함께 켠다. 오른쪽 최소 폭과 간격은 720px부터 320px·28px, 900px부터 340px·40px다. 한 열은 정적 배치다.
  - 전체·관리자 학생별·학생 본인 노트 표는 각각 750·760·640px에서 제목 칸 240px를 확보한다. 더 좁으면 제목·그룹과 날짜·열람 등으로 두 줄을 꾸리고 보기 선호와 정렬을 유지한다.
  - 정기 과제는 348px부터 두 열, 528px부터 세 열로 날짜 칸마다 168px 이상을 준다. 344px 미만에서는 요일을 월–목, 금–일로 나눈다.
  - 월 달력이 700px보다 좁으면 선택 날짜 목록을 쓴다. 주의 시간 칸은 겹쳐 그리지 않고 각 일정의 유효 폭이 44px 미만이 되면 그 시간대 목록을 여는 버튼으로 묶는다.
- 레슨·피드백의 행 버튼은 정밀 포인터와 호버가 모두 가능한 넓은 화면에서만 평소 숨긴다. 터치는 44×44px로 보이고 모바일 레슨은 기존 편집 모드에서 보인다. 학생 디깅은 같은 포인터 조건과 본문 폭 860px를 모두 확보하면 표를 쓰고, 나머지는 같은 입력·저장 상태를 쓰는 카드와 별점당 44px를 쓴다.
- 독립 route(`/community` 등)는 모바일에서도 포탈 복귀·휴지통 같은 상위 이동 경로를 숨기지 않는다.
- 넓은 표는 mobile에서 핵심 label-value list로 대체한다.
- 폭마다 구역 순서가 다르면 문서 순서를 화면 순서와 같게 둔다. 상태 없는 구역은 폭마다 한 벌만 보이게(`md:hidden`·`max-md:hidden`) 두 번 렌더한다(학생 홈의 할 일·다가오는 일정). 과제 상세 머리도 같은 방식이다. 입력 폼이나 확인 상태를 가진 구역은 두 벌로 둘 수 없으므로 폭마다 같은 순서로 둔다(관리자 학생 상세는 두 폭 모두 레슨 일정 → 커리큘럼). `order`·`reading-flow`는 Safari·Firefox에서 읽기 순서를 바꾸지 못하므로 쓰지 않는다.
- 768–1279px 캘린더 상세는 오른쪽 서랍(CalendarTablet 보드), 1280px 이상은 달력 옆 비모달 패널이다.
- CTA 문구는 desktop에서 줄바꿈되지 않게 짧고 구체적으로 작성한다.
- 문서 페이지는 `100dvh` 기반 최소 높이를 사용한다. 포탈 shell은 `100dvh`(좁은 화면은 52px 위쪽 막대를 뺀 `h-app`) 안에 스크롤 영역을 두고, 캘린더는 헤더를 제외한 남은 공간을 사용한다.
- 공개 캘린더 연결 설정은 캘린더 아래 접힌 disclosure 안에 둔다. 관리자 학생 선택은 캘린더 머리의 보기 세그먼트 옆에 둔다. 캘린더 보기는 넓은 화면 월·주·일별·전체, 좁은 화면 월·일별·전체다.

## 상태 완결성 점검

새 데이터 영역은 다음을 함께 구현한다.

1. 최종 모양을 반영한 loading 상태
2. 비어 있는 이유와 가능한 다음 행동
3. 맥락 안의 error와 재시도 경로
4. pending control의 disabled와 진행 문구
5. 성공 결과의 즉시 반영과 필요한 상태 안내

대시보드와 커뮤니티의 첫 진입 셸과 `loading.tsx`는 `SectionRouteSkeleton`에서 주소와 역할에 맞는 화면을 고른다. 제목, 탭, 필터, 버튼, 열과 반응형 기준은 완료 화면의 배치 컴포넌트에 한 번만 둔다. 조회 결과가 들어갈 자리에만 `SkeletonText`나 행을 넣고, `SkeletonRegion`이 불러오는 중임을 한 번 알린다. 승인 전에는 이름·건수·권한에 따른 조작을 표시하지 않는다. 초안 복원, 실시간 연결, 링크 미리 읽기는 로딩 UI에서 시작하지 않는다.

앱 안 이동에서 이전 화면이 사라진 뒤 새 본문과 `loading.tsx`가 모두 비는 동안에는 `RouteContentSlot`이 같은 로딩 화면을 표시한다. 가이드는 이미 열린 목차를 유지하고 본문만 채운다. 이때 본문 자식은 한 번만 렌더하며 편집기 안쪽의 변경은 관찰하지 않는다.

관리자 노트에서 “옆에 열기”나 “날짜 메모 옆에 열기”로 같은 셸 안의 보조 칸 하나를 연다. 셸 본문이 53.5rem 이상이면 16px 손잡이를 사이에 두고 기본 55:45로 나눈 뒤 각각 스크롤한다. 주 칸 최소 30rem, 보조 최소 22.5rem을 지킨다. 이름 있는 세로 손잡이의 2px 톤 막대를 끌거나 좌우 방향키로 16px씩 움직이고 Home·End로 끝값을 고른다. 터치에서는 너비 바로 조절 키를 쓴다. 보조는 패널 톤을 쓰고 선과 둥근 모서리는 두지 않는다. 그보다 좁으면 주·보조를 전환하며, 48rem 미만에서 주 화면으로 돌아가는 키는 기존 상단 막대가 맡는다. 57.5rem 이상에서 메뉴를 접으면 두 칸이 들어가는 경우에는 “메뉴 접고 나란히 보기”를 제안한다. 사용자가 그 키를 눌러야 메뉴가 접힌다. 나란히 볼 때 수업 도구는 주 노트 머리줄에서 서랍으로 열고 기기별 접기 설정은 보존한다. 보조를 열면 제목에, 닫으면 열었던 키에 초점을 둔다. 저장 중인 날짜 메모의 이탈 확인에서는 먼저 취소 키로 초점을 보낸다. 옆 노트의 실시간 편집에서는 보조 머리에 독립 저장 상태와 변경 이력·주 화면에서 열기 키를 배치한다. 수업 도구와 타이머는 주 노트에서 사용한다. 옆 노트의 닫기·교체 확인도 취소 키에 먼저 초점을 둔다.

대시보드는 `error.tsx`에서 같은 화면 안에서 재시도한다. 다른 경로의 오류는 앱 루트 `error.tsx`가, 루트 레이아웃 자체의 오류는 `global-error.tsx`가 같은 한국어 재시도 화면으로 받는다.

## 변경 점검

- 임의 hex와 raw red, green, blue, orange 계열 status class가 새로 추가되지 않았는가
- 되돌리기 어려운 동작이 브라우저 기본 `confirm`·`alert`·`prompt` 대신 화면 안의 `ConfirmPanel`을 쓰는가. `npm run check:ui`가 기본 대화상자 호출을 거부한다.
- 색 utility가 `globals.css`에 정의된 token만 참조하는가. Tailwind 4는 없는 token의 class를 조용히 버리므로 `*-foreground` 누락은 `npm run check:ui`가 거부한다.
- 빨강(`highlight`)이 오늘·지금·현재 위치 램프와 막대에만 쓰이고, 주 버튼은 글자색 키인가
- radius가 control, container, overlay 규칙을 따르는가
- button·input·focus·placeholder 대비가 충분한가
- keyboard, mobile 1열, empty·loading·error 상태가 있는가
- 실제 데이터가 없는 상태를 추정한 문구가 없는가
- 보이는 문구가 짧고 구체적인 한국어로 통일되었는가
- 날짜·시각을 `src/lib/kst-format.ts`의 `formatKst`·`formatKstShortDate`로만 표시하는가. Worker SSR은 UTC로 실행되므로 `toLocale*String`·`Intl.DateTimeFormat`·`date-fns` 직접 호출은 `npm run check:ui`가 거부한다.

## 응답 대기 표시(캔버스 States "응답을 기다리는 중")

- 화면 이동은 위쪽 가장자리 2px 먹색 막대(`NavigationProgress`, 120ms 지연, 움직임을 줄이면 멈춘 막대). 사이드바 메뉴는 누른 메뉴의 아이콘 자리가 회전 표시로 바뀐다.
- 버튼은 `Button pending`으로 비활성화와 글자 앞 회전 표시(`ButtonSpinner`, 14px). 아이콘 버튼은 아이콘 자리를 회전 표시로 바꾸고 이름은 sr-only로 남긴다.
- 커뮤니티 게시판 줄은 공지 · 믹스셋 | # 채널을 한 줄에 두고(좁은 화면은 가로 스크롤), 활성 항목은 아래 2px 선이다. 목록 줄 메타는 작성자 · 날짜 · 댓글 N.


### 수업 도구의 비공개 메모

- 날짜별 메모 편집 영역 머리에 학생 이름, 날짜, “나만 보기”를 표시한다. 그룹 노트는 학생 선택을 앞에 두고 “날짜별”과 “학생 전체” 키를 구분한다.
- 이전 노트 메모는 톤이 있는 접힘 판에 둔다. 날짜가 바뀌는 중에는 기존 날짜를 표시하고 시점 넣기를 잠근다. 입력이 남았다면 “기존 날짜 계속”과 “새 날짜 열기”를 같은 곳에서 고른다.
- 메모 메뉴와 학생 상세의 “이 날 노트” 목록은 노트의 개인·그룹 구분과 제목, 수정 시각을 누를 수 있는 행으로 표시한다.
