# 기술 명세

## 아키텍처 개요

`portal`은 Next.js App Router 기반의 인증형 웹 애플리케이션이다. React Server Component가 초기 데이터를 조회하고 client component가 탭·필터·작성 상태를 관리한다. 데이터 mutation은 server action, 인증은 NextAuth credentials provider, 저장소 접근은 Drizzle ORM이 담당한다.

```text
Browser
  └─ Next.js App Router
      ├─ auth·role redirect
      ├─ student/admin portal shell
      ├─ shared community·Q&A routes
      ├─ server actions
      ├─ calendar feed API
      ├─ collab token API(POST /api/collab/token)
      └─ calendar connection API(Google OAuth)
          ├─ Drizzle ORM → Cloudflare D1 / local SQLite
          ├─ Worker upload route → R2 binding
          └─ calendar sync engine → Google Calendar API / iCloud CalDAV

OpenNext → Cloudflare Worker
  └─ worker.ts: /api/collab/ws/<key> → Durable Object DocumentRoom(문서별 Yjs room, SQLite)
```

## 실제 소스 기준

| 영역 | 파일/경로 | 확인 내용 |
|---|---|---|
| Root·dashboard redirect | `src/app/page.tsx`, `src/app/(app)/dashboard/page.tsx` | session role별 시작 경로 |
| Auth | `src/auth.ts`, `src/auth.config.ts`, `src/proxy.ts` | credentials, session, route access |
| Student portal | `src/app/(app)/dashboard/student/page.tsx`, `src/components/student-portal/` | 오늘 요약·통합 워크스페이스·커뮤니티 |
| Admin portal | `src/app/(app)/dashboard/admin/page.tsx`, `src/components/admin-portal/` | 업무함·학생·일정(공지·커뮤니티는 `/community`) |
| Shared flows | `src/app/(app)/community/`, `src/app/(app)/dashboard/qna/` | 게시판·Q&A |
| Data aggregation | `src/lib/actions/unifiedItems.ts`, `src/lib/unified-item-normalization.ts`, `src/lib/utils/unifiedItemUtils.ts` | 학생 스페이스·포탈 출처를 포함한 레슨·일정·노트·디깅·Q&A·과제 통합 |
| DB schema·client | `src/db/schema.ts`, `src/db/client.ts` | table, D1/local SQLite 선택 |
| Server actions | `src/lib/actions/` | query, mutation, revalidation |
| Security helpers | `src/lib/auth-guard.ts`, `src/lib/active-profile.ts`, `src/lib/sanitize-html.ts` | active profile·DB role·ownership, AST allowlist rich text sanitize |
| Local draft account boundary | `src/components/auth/`, `src/lib/account-cleanup-client.ts`, `src/lib/account-terminal-lock.ts`, `src/lib/local-draft-continuity-client.ts`, `src/lib/document-server-draft-logout.ts`, `src/lib/document-server-draft-discard-api.ts`, `src/app/api/document-drafts/discard/route.ts` | 기기 초안 목록·명시 폐기, 로그아웃·계정 전환·삭제 신호 정리 |
| Server draft continuity(공동 편집 이전 계약) | `src/lib/actions/documentDrafts.ts`, `src/lib/document-server-draft-atomic.ts`, `src/lib/document-server-draft-queue.ts` | 화면이 더 이상 쓰지 않는다. 클라이언트 동기화 hook과 상태 표시(`useSyncedFormDraft`, `useDocumentServerDraftSync`, `ServerDraftStatus`)는 2026-11-13에 지웠다. server action·대기열 모듈과 `document_server_drafts`는 남아 있으며 이전 초안 보관함이 읽고 로그아웃이 옛 대기열을 폐기한다 |
| Realtime collaboration | `worker.ts`, `src/lib/collab/**`(`protocol.ts`, `token.ts`, `authorize.ts`, `token-handler.ts`, `worker-route.ts`, `room-core.ts`, `document-room.ts`, `server-env.ts`, `doc-key.ts`), `src/lib/collab/client/**`, `src/app/api/collab/token/route.ts`, `src/components/editor/CollabPresence.tsx`, `src/components/notes/useLiveCollabNote.tsx` | 문서별 room(DO)·토큰·권한·저장 탭 선출·시드·reset, 읽기 전용 노트 실시간 보기 |
| Legacy draft archive | `src/app/(app)/dashboard/drafts/page.tsx`, `src/components/drafts/LegacyDraftArchive.tsx`, `src/lib/actions/legacyDrafts.ts`, `src/lib/legacy-draft-content.ts` | 이전 로컬·서버 초안과 복구본의 읽기 전용 보관함(복사·삭제만) |
| Route auto refresh | `src/components/app-shell/RouteAutoRefresh.tsx` | 목록·홈·상세의 주기 재조회(기본 30초, 업무함·학생 상세 60초, 게시물·가이드는 창 복귀 때만)와 history 복귀 재조회. 학생별 노트 목록은 저장 알림도 받는다 |
| 서버 값 반영 | `src/lib/hooks/useServerState.ts` | 작업 탭은 본문을 마운트한 채 두므로, 서버 props를 고쳐 보이는 state는 `useState(initial)` 대신 이 훅으로 새 값을 받는다 |
| 편집기 링크 메뉴 | `src/components/editor/EditorLinkMenu.tsx` | 커서가 링크 안에 있을 때 열기·복사·수정·제거. 열 수 있는 주소 판정은 `editor-link.ts` |
| Document lifecycle | `src/lib/document-lifecycle-atomic.ts`, `src/lib/post-atomic.ts`, `src/lib/qna-atomic.ts` | 게시물·Q&A version CAS, 불변 이력·receipt, 휴지통·복원·purge·tombstone 원자 경계 |
| Storage | `src/lib/r2.ts`, `src/lib/media-lifecycle-atomic.ts`, `src/lib/actions/upload.ts`, `src/app/api/media/` | Worker 경유 staging upload(`PUT /api/media/upload/[id]`)·binding seal, D1 registry·삭제 outbox, 본문 이미지 연결(`src/lib/document-image-references.ts`), 인증 delivery |
| Account privacy | `src/lib/account-privacy-atomic.ts`, `src/lib/actions/accountPrivacy.ts`, `src/app/api/account-cleanup/` | 학생 본인 원자 삭제, 기기 cleanup digest, 30일 raw-ID alias |
| Calendar feed | `src/app/api/calendar/feed/route.ts`, `src/app/api/calendar/[studentId]/route.ts`, `src/lib/calendar-feed.ts` | opaque v2 token과 legacy v1 접근 |
| Assignment tasks | `src/lib/actions/assignmentTasks.ts`, `src/lib/assignment-recurrence.ts`, `src/lib/assignment-task-generation.ts`, `src/lib/assignment-submission.ts`, `src/components/admin/assignments/` | 관리자 출제·정기 과제 규칙, 조회 시 회차 생성, 형식별 제출 검증 |
| Guide | `src/lib/actions/guide.ts`, `src/lib/guide-store.ts`, `src/lib/guide-content.ts`, `src/lib/guide-asset-handlers.ts`, `src/lib/guide-import.ts`, `scripts/guide-import/build.ts`, `src/components/guide/` | 공용 가이드 CRUD·순서·이미지, 블록 앵커, 구간 질문 위치, Claude 문서 export 가져오기 |
| Calendar sync | `src/lib/calendar-sync/`, `src/lib/actions/calendarSync.ts`, `src/app/api/calendar-connections/`, `src/components/admin/calendar-sync/` | provider client(Google·CalDAV), 양방향 엔진, 자격 증명 암호화, OAuth route, 관리자 연결·매핑 화면 |
| Scheduled maintenance | `worker.ts`, `src/lib/scheduled-maintenance.ts`, `src/db/d1-context.ts` | request context 없는 Cron에서 bounded account alias·media outbox 수렴 |
| Deploy | `open-next.config.ts`, `wrangler.toml`, `wrangler.scheduled.toml`, `wrangler.maintenance.toml` | application·예약 정리·점검용 Worker artifact와 binding 경계 |

## 런타임과 프레임워크

| 영역 | 값 |
|---|---|
| Runtime | Node.js 22 이상, Cloudflare Workers |
| Framework | Next.js 16.4 App Router(Turbopack), React 19, OpenNext Cloudflare 1.20 |
| Language | TypeScript |
| Styling | Tailwind CSS 4 |
| UI | Radix UI, FullCalendar, Recharts, Lucide |
| Auth | NextAuth v5 Credentials |
| Data | Drizzle ORM, Cloudflare D1, local SQLite fallback |
| Storage | Cloudflare R2, S3-compatible SDK |
| Editor | Tiptap |
| Deploy | OpenNext for Cloudflare, Wrangler |

### Worker 첫 요청 비용(2026-11-14)

- isolate가 새로 뜬 뒤 첫 요청은 그 화면이 쓰는 서버 chunk(RSC·SSR)를 모두 평가한다(로컬 측정에서 첫 요청 350~470ms, 이후 요청 35~50ms). 운영 7일(2026-11-07~14) 요청 CPU는 p50 13ms, p90 264ms, p99 843ms라 사용자가 적은 이 앱에서는 새 isolate의 첫 요청이 CPU 대부분을 차지한다(GraphQL `workersInvocationsAdaptive`, route별 분해는 없다). 여러 화면이 쓰는 모듈은 한 동작에서만 쓰는 무거운 라이브러리를 정적 import하지 않는다.
- 내용이 고정된 응답은 Worker를 깨우지 않는 정적 파일로 둔다. `public/icon.svg`·`public/manifest.webmanifest`는 app 파일 규칙(`icon.svg`·`manifest.ts`) 대신 정적 asset이고 루트 layout `metadata`가 링크한다(manifest 값은 `portal-mark.test.ts`가 코드 상수와 대조). `public/robots.txt`(모두 허용, 전과 같은 효과)와 `public/_redirects`(iOS가 직접 찾는 `/apple-touch-icon*.png` → `/icons/apple-touch-icon.png`)도 Worker 없이 답한다.
- `public/_headers`가 `/_next/static/*`(이름에 hash가 있는 JS·CSS·폰트)에 `Cache-Control: public,max-age=31536000,immutable`을 붙인다. 정적 asset 기본값(`max-age=0, must-revalidate`)이면 페이지를 열 때마다 chunk·폰트를 하나씩 다시 확인한다. 이름이 고정된 public 파일(`sw.js`, 아이콘, splash)은 규칙에 넣지 않는다.
- 학생 홈·학생별 노트 목록·Q&A 스레드의 `CollabNotifyRefresh`는 마운트 뒤 yjs·`CollabProvider`를 동적으로 불러온다. 연결하지 못하면 `RouteAutoRefresh`로 주기적으로 다시 받는다.
- `src/lib/collab/server-env.ts`는 HTML↔Yjs 변환(`server-restore`: yjs·linkedom·tiptap 전체 확장·코드 강조)을 `loadServerRestore()`로 복원·repair 때만 불러온다. action·route는 `server-restore`를 정적 import하지 않는다(노트 checkpoint·게시물 dirty 비교도 같은 loader).
- 관리자·학생 첫 화면(`CalendarSection`)의 Q&A 작성 폼과 일정 상세의 노트 상세(`UnifiedItemDetail` → `UnifiedNoteDetail`)는 `retryableLazy`(`src/components/ui/retryable-lazy.tsx`, `React.lazy`+`Suspense`)로 나눈다. 내려받기 실패(`LazyLoadError`)만 그 자리의 `LazyLoadFailed`(안내 한 줄과 "다시 시도")로 받고 "다시 시도"는 lazy component를 새로 만들어 그 조각만 다시 받는다. `loading`·`failed`는 조각이 받을 props를 함께 받아, 노트 상세는 두 상태 모두에서 제목을 받은 뒤와 같은 모양으로 먼저 보인다. 조각이 그려지다 던진 오류는 다시 던져 route 오류 화면이 맡는다(2026-11-14). 둘 다 패널을 열 때만 렌더하고, `useIdlePreload`가 화면이 뜬 뒤 한가할 때 미리 받는다(미리 받기가 끝나기 전에 열면 그 자리에 "준비하는 중"·"불러오는 중"을 잠깐 보인다). 정적 import로 되돌리면 첫 화면 SSR이 편집기 묶음(약 0.9MB)을 다시 평가한다.
- `drizzle(binding, { schema })`는 부를 때마다 schema 전체의 관계 설정을 새로 만든다(Node 측정 호출당 약 0.9ms, schema 없이는 0.005ms). 데이터 함수마다 `createDb()`/`createDbContext()`를 부르므로 `src/db/d1-drizzle.ts`의 `d1DrizzleFor()`가 같은 D1 바인딩이면 인스턴스를 다시 쓴다(WeakMap, 로컬 SQLite도 연결 단위로 같다). scheduled(`worker.ts`)도 `createD1DbContext()`로 같은 함수를 쓴다.
- `src/lib/r2.ts`는 `@aws-sdk/client-s3`를 정적 import하지 않는다. 운영은 R2 바인딩을 쓰고, 바인딩이 없을 때(`next dev` 등)만 `createR2Client()`가 SDK를 동적으로 불러온다. 정적 import면 학생·관리자·커뮤니티 페이지 첫 요청이 SDK 모듈 평가(관리자 냉시작 프로파일 약 31ms)를 치른다.
- 로컬 wrangler dev 측정(5회 중앙값, 같은 조건): 첫 요청 CPU 관리자 `/dashboard/admin` 469→354ms, 학생 `/dashboard/student` 457→376ms. 이후 요청은 35~50ms로 같다.

## 주요 route

| Route | 역할 |
|---|---|
| `/` | session role에 따라 portal 또는 login으로 이동 |
| `/login` | credentials login |
| `/dashboard/student` | 학생 원페이지 포탈 |
| `/dashboard/admin` | 관리자 원페이지 포탈 |
| `/dashboard/student/notes` | 학생 노트 목록 |
| `/dashboard/student/assignments/[id]` | 과제 재생·타임라인 피드백. 학생 본인과 관리자만 열고, 검증된 `returnTo`로 직전 화면에 복귀한다. 관리자에게는 제출 학생을 표시한다 |
| `/dashboard/student/notes/new` | 학생 본인 노트 전체 화면 작성 |
| `/dashboard/guide` | 공용 가이드 페이지 목록(사이드바 "가이드"). 학생은 열린 페이지만 보고, 가이드가 닫힌 학생은 메뉴에 없으며 주소로 들어오면 안내만 본다. 관리자는 페이지 추가·순서 변경 |
| `/dashboard/guide/[pageId]` | 가이드 페이지 읽기. 학생은 자기에게 열린 페이지에서 문단을 골라 질문하고 본인 질문 위치를, 관리자는 모든 학생의 질문 위치를 본다. 열리지 않은 페이지는 404다 |
| `/dashboard/guide/[pageId]/edit` | 관리자 전용 가이드 편집(공동 편집 room·이탈 보호, 삭제) |
| `/dashboard/admin/calendar-sync` | 관리자 캘린더 동기화 설정(운영 도구에서 진입): 서버 설정 안내, Google·iCloud 계정 연결·해제, 학생·그룹별 캘린더 매핑·지금 동기화·오류 표시 |
| `/dashboard/student/digging` | 학생 본인 디깅 보드: 트랙 값 편집·삭제, 컬럼 관리. 검증된 `returnTo`로 복귀 |
| `/dashboard/admin/students/[id]/notes` | 관리자 대상 학생 노트 목록 |
| `/dashboard/admin/students/[id]/notes/new` | 관리자 대상 학생 노트 전체 화면 작성 |
| `/dashboard/notes/[noteId]` | 권한 검증된 개인 노트 읽기·이어쓰기. 다른 작성자의 노트(학생이 Stann의 수업 노트를 볼 때)는 같은 room에 읽기 토큰으로 연결해 제자리에서 갱신하는 읽기 화면이다(`LiveNoteArticle`·`useLiveCollabNote`) |
| `/dashboard/notes/[noteId]/history` | 개인 노트 불변 revision 조회·선택 복원 |
| `/dashboard/notes/trash` | 권한 범위의 개인 노트 휴지통·복원·관리자 영구 삭제 |
| `/community/[postId]/history` | 커뮤니티 게시물 불변 full-snapshot revision 조회·선택 복원. 바로 앞 revision과 `media_url`을 비교(`describeRevisionLinkChange`)해 링크만 바뀐 수정은 "링크 변경"으로, 다른 변경과 함께면 메타에 덧붙이고 펼친 내용에 이전 → 새 링크를 보인다 |
| `/community/trash` | 권한 범위의 게시물 휴지통·복원·관리자 영구 삭제 |
| `/dashboard/admin/students/new` | 학생 추가 |
| `/dashboard/admin/students/[id]` | 학생 상세: 개요·과제·디깅·노트·Q&A 탭. 개요 탭은 레슨을 관리한다. 커리큘럼 모듈 관리는 코드에 남아 있지만 `src/lib/curriculum-visibility.ts` 스위치로 숨겨져 있다. 과제 탭은 출제 과제·정기 과제 관리(`AdminAssignmentsPanel`)와 제출 최신순·과제별 피드백 수를 보여 준다 |
| `/dashboard/admin/categories` | 자유 게시판 채널 추가·수정·삭제. 게시물이 참조하는 주소 식별자(slug)는 생성 뒤 바꾸지 않고 이름·설명·정렬 순서만 수정한다. 관리자 커뮤니티 section과 `/community`에서 진입 |
| `/dashboard/qna/**` | Q&A 목록·작성·상세·불변 event 이력·휴지통 |
| `/community/**` | 커뮤니티 목록·작성·상세 |
| `/community/surveys/**` | 익명 설문(FR-051). 목록은 게시판 줄의 "설문", 관리자는 `new`·`[id]`(결과·열기·닫기·지우기)·`[id]/edit`, 학생은 `[id]` 응답. 데이터 `0048_community_surveys`(`surveys`·`survey_questions`·`survey_answers`·`survey_responses`), action `src/lib/actions/surveys.ts`, 규칙·집계 `src/lib/survey.ts`. 질문의 예시(`help`)와 직접 입력 선택지 이름(`other_label`)은 `0050`이고, 직접 쓴 글은 답의 `note`에 남아 구조 잠금 대상이 아니다. 이름 공개는 `surveys.show_names`와 제출 시점의 `survey_responses.named`(`0052`)로 정하며, named가 아닌 응답은 이름·학생 id·응답 묶음을 서버 응답에 넣지 않는다. 결과 공개는 `surveys.public_results`, 여러 번 답하기는 `surveys.repeatable`과 요청별 `survey_responses.entry_key`(`0054`, 한 번 설문은 빈 값)로 정한다. 새 응답은 늘 named이고, 응답이 있으면 비공개에서 공개로 바꾸지 않는다. 응답이 있는 설문을 고칠 때는 `options` 배열의 자리를 옮기지 않는다. 답은 그 순번을 저장하므로 보이는 순서와 지운 선택지는 `option_view`에, 지운 질문은 `removed_at`에, 응답 뒤 더한 질문은 `added_at`에 둔다(`0056`, `src/lib/survey-edit.ts`). 휴지통은 `surveys.deleted_at`, 확인함은 `survey_responses.acked_at`이다. 조건부 질문은 `survey_questions.show_if`(`0053`, 앞 질문 순서와 선택지)로 두고 학생 화면·저장·결과가 `visibleSurveyQuestions` 하나로 판정한다. 네 화면 모두 작업 탭이고(목록·설문·만들기·고치기가 각각 한 작업) 만들기·고치기는 관리자만 탭이 된다 |
| `/dashboard/calendar` | 공유 캘린더 |
| `/api/calendar/feed` | raw 계정 ID를 URL에 넣지 않는 opaque v2 token `.ics` feed |
| `/api/calendar/[studentId]` | session과 기존 v1 서명 token 호환 `.ics` feed |
| `/api/media/[mediaObjectId]` | owner·게시물 audience·Q&A 참여자 권한을 재검증하는 private media delivery |
| `/api/account-cleanup/register` | 인증된 학생 기기의 cleanup token digest 등록 |
| `/api/account-cleanup/status` | 삭제 신호만 반환하는 익명·same-origin·no-store 상태 조회 |
| `/api/guide-assets` | 관리자 전용 가이드 이미지 업로드(JPG·PNG·GIF·WebP, 10MB, R2 `guide/<uuid>`) |
| `/api/guide-assets/[assetId]` | 관리자와, 그 이미지가 쓰인 페이지가 열린 학생에게 가이드 이미지 전달(그 밖에는 404) |
| `/api/collab/token` | `POST`. 세션과 문서 권한을 확인해 60초 HMAC 연결 토큰(`mode` read/write, 150초 lease·발급 시각·노트/게시물 lifecycle 표지 포함)을 발급한다. `proxy` 대상에서 빼 로그아웃 상태에는 redirect 대신 401/403을 돌려준다. 공동 편집 binding이 없으면 `{ collab: false }`(혼자 모드). 같은 origin만 허용, `no-store` |
| `/api/collab/ws/<key>` | WebSocket. Next route가 아니라 `worker.ts`가 먼저 가로채 토큰 서명·만료·key를 확인하고 `DOC_ROOMS`의 `DocumentRoom`으로 넘긴다. 토큰은 `Sec-WebSocket-Protocol: portal-collab, <token>`으로 받아 URL·요청 log에 남지 않는다 |
| `/dashboard/drafts` | 이전 초안 보관함(읽기 전용). 계정 메뉴에서 진입 |
| `/api/calendar-connections/google/start` | 관리자 Google 연결 시작: state·PKCE를 봉인 cookie에 담고 Google 동의 화면으로 이동 |
| `/api/calendar-connections/google/callback` | Google OAuth redirect URI. cookie의 state·관리자·만료를 확인하고 code를 token으로 바꿔 연결을 저장한 뒤 설정 화면으로 돌아간다 |
| `/api/calendar-connections/google/notify` | Google 변경 알림 수신. 로그인 없이 channel id·token으로만 검증한다 |

`/dashboard/student/assignments`, `curriculum` 목록 경로는 원페이지 포탈로, 예전 `/dashboard/admin/students/[id]/digging`은 학생 상세 디깅 탭으로 redirect한다. 노트 목록과 디깅 보드는 별도 route를 사용한다.

`/community`는 URL의 게시판·채널을 서버에서 확정해 채널 목록과 첫 페이지(30개)를 함께 렌더하고, 이후 게시판·채널 전환과 "게시물 더 보기"만 client에서 읽는다. 게시판 줄은 공지·믹스셋과 자유 게시판 채널(#)을 한 줄로 둔다. `getCommunityPostPage`는 공지·믹스셋을 고정 우선, 자유 게시판을 채널별 최신순으로 정렬하고 (고정 여부, 작성 시각, ID) keyset cursor로 겹침 없이 이어 읽으며, 모든 게시판 목록에 미리보기에 필요한 본문 앞 4,096자와 댓글 수(`comments` 집계 서브쿼리)만 보낸다. 받은 목록과 현재 위치가 다르면 빈 상태 대신 skeleton을 보이며, 자유 게시판 채널이 없으면 관리자에게는 채널 추가 경로를, 학생에게는 대기 안내를 보인다.

학생 홈은 게시물 본문 없이 공지 3개의 요약만 읽는다. 예전 포탈 구역 주소 `?section=community`(학생·관리자)와 `?section=announcements`(관리자)는 `/community`(공지는 `boardType=ANNOUNCEMENT`)로 redirect한다. 통합 일정의 노트는 본문 앞 4,096자만 읽어 240자 평문 미리보기로 전달하고, 상세 패널을 열 때 해당 노트 본문만 권한을 다시 확인해 불러온다.

학생 포탈의 기본 section은 `오늘`이다. 통합 item에서 다음 일정, 피드백이 있는 제출, Q&A 상태를 순수 selector로 분류하고 최근 공지와 실제 작성 경로를 함께 제공한다. `lessons` 행은 `EVENT`/`LESSON` 항목으로 포함하므로 다음 일정 selector와 워크스페이스에서 같은 계약을 사용한다. 관리자 출제 과제는 마감·제출 상태를 갖지만, 읽음 상태는 schema에 없으므로 추정하지 않는다. 캘린더(월·주·일별·전체 하나의 세그먼트, 좁은 화면은 주 없음·기본 일별)와 과제는(커리큘럼은 숨김 스위치가 켜졌을 때만) `워크스페이스` section에서 기존 기능을 유지한다. 주소 `create=today`(학생)·`create=lesson`(관리자)은 빠른 만들기·레슨 예약을 한 번 열고 `replaceState`로 지운다. view 없이 들어오면 기기에 저장된 캘린더 계열 보기(달력·일별·전체)만 복원한다.

캘린더(`UnifiedCalendar`)는 FullCalendar를 `timeZone="UTC"`로 두고 KST 벽시계 시각(실제 시각 + 9시간, 한국은 일광절약시간 없음)을 넣어 기기 시간대와 무관하게 칸을 KST로 맞춘다(`src/lib/calendar-interaction.ts`). 끌어 옮기기는 클라이언트 판정(일정·레슨은 그 학생 본인과 관리자 — 2026-10-26 사용자 결정, 노트는 관리자 또는 그 학생 본인 — 2026-11-23부터 Stann이 만든 노트도)과 같은 규칙을 서버가 다시 검사한다: `moveCalendarEvent`(학생 본인 또는 관리자가 대상 학생 ID로, 기존 patch 검증), `moveLesson`(학생 본인 또는 관리자, 대상 학생 레슨), `movePrivateNoteDate`(현재 revision의 제목·본문을 그대로 두고 날짜만 바꾸는 새 revision, 이미 그 날짜면 쓰기 없는 성공으로 재전송을 흡수). 화면은 저장 전 이동을 먼저 보여 주고, 저장된 이동은 다시 받은 목록이 반영할 때까지 유지하며, 같은 항목의 겹친 이동은 마지막 요청만 반영한다. 끌 수 없는 항목(다른 학생의 노트·디깅·Q&A·과제·외부 캘린더)은 끌려고 하면 이유를 알린다. 상세 패널은 수정 권한(관리자 또는 그 학생 본인)이 있는 노트를 문서 페이지와 같은 `NoteEditorForm`으로 바로 편집하고(자동 저장·초안·충돌 보호 동일, 저장·업로드 중 닫힘 잠금), 저장 결과를 캘린더 항목에 반영한다. 수정 권한이 없는 노트(`UnifiedNoteDetail` 읽기 전용 분기)는 `useLiveNote`로 head를 폴링해 바뀐 본문만 바꾸고 같은 `onUpdated`로 캘린더 항목의 제목·날짜를 맞춘다. 칸 선택·터치 탭은 `CalendarQuickCreate`를 열어 노트(작성 화면 `?title=&date=`), 일정(`createCalendarEvent`), 레슨(`createLesson`)을 만든다. 관리자 일정 section은 선택한 학생의 캘린더에서 레슨을 예약·이동하고, 레슨 상세에서 시간 변경과 취소 우선 2단계 삭제를 제공한다. 결과는 현재 학생의 캘린더 상태에 즉시 반영하고, 학생을 바꾼 뒤 도착한 늦은 결과는 다른 학생 캘린더에 섞지 않는다.

관리자 포탈의 기본 section은 `업무함`이다. 전체 Q&A 중 미답변 항목, feedback이 없는 assignment, 오늘(KST) 자정부터 조회 시각 기준 7일 뒤까지의 포탈 레슨과 연결 일정을 조회한다. 학생 목록의 다음 레슨은 포탈 레슨과 그 학생에게 연결한 바깥 캘린더(관리자 양방향 동기화로 연결된 일정·원격 반복 일정 사본, 학생 공개 iCal 구독) 앞으로 90일 일정 중 가장 이른 것이다(2026-11-03 사용자 결정: 연결된 일정은 모두 레슨으로 센다, `src/lib/connected-next-lesson.ts`). 캘린더를 연결한 학생이 포탈에서 만든 개인 일정도 바깥 캘린더로 나가면서 연결된 일정이 되므로 같이 센다(2026-11-14 사용자 결정: 출처를 가리지 않고 지금대로 둔다). 공개 iCal은 작업 탭을 쓰지 않는 관리자 홈에서만 첫 화면 뒤에 읽어 학생 목록과 업무함에 더하고, 읽지 못하면 건너뛴다. 학생 상세 개요의 레슨 일정도 같은 연결된 일정(앞으로 90일)을 앞으로의 레슨에 섞어 제목·출처와 함께 보이며, 여기서는 지울 수 없다. 질문과 과제는 오래 기다린 항목부터 보여주고 실제 Q&A·과제 상세로 연결한다. 일정 section은 선택한 학생 스페이스를 상시 표시하고 각 통합 항목의 스페이스·출처를 식별한다. 업무함에서 연 Q&A(`buildQnaQueueHref`, `returnTo`가 업무함)는 업무함으로 돌아가고 답한 뒤 `getNextOpenThread`의 다음 미답변 질문 줄을 보인다(과제 피드백의 다음 대기와 같은 방식, Q&A 목록·알림에서 열면 없음). 업무함은 `buildTodayLessons`로 같은 학생·시각의 레슨을 한 번만 세고 멤버 모두 같은 시각인 그룹은 회차마다 한 줄로 합친다. 오늘은 이미 시작한 수업까지, 이번 주는 내일부터 표시한다. 학생 상세 머리 이름의 학생 바꾸기는 `StudentSwitcher`(넓은 화면 메뉴, 좁은 화면 시트, 그룹별 묶음)이고 보고 있던 탭을 그대로 둔다(③). 관리자 전체 노트는 학생 필터가 있으면 그 학생의 새 노트 링크를 두고 돌아올 곳을 같은 목록으로 넘긴다(④).

학생 본인 워크스페이스의 상세 패널은 `PORTAL`·`CALENDAR_EVENT` 항목에 수정·삭제를, 본인 포탈 레슨에 시간 변경을 제공한다. 관리자 화면(`canManageLessons`)은 학생 일정에 시간 변경과 삭제를 보여 주고(`CalendarEventActions`의 `studentOwner`, 그룹 사본을 옮길 때는 분리 확인), `deleteCalendarEvent(eventId, studentId)`는 대상이 본인이 아니면 `requireStudentOwnerOrAdmin`으로 관리자·활성 학생을 확인한 뒤 그 학생의 link를 DELETED로 남기고 그 학생 소유 행만 지운다. 수정은 form 상태를 반환하는 `updateCalendarEventDetails`가 owner 조건으로 갱신하고, 삭제 성공 항목은 서버 목록 갱신 전에도 화면에서 즉시 제외한다. 수정 form은 연 값을 `opened.<칸>` hidden input으로 함께 보내고, 서버는 `pickEditedCalendarEventFields`(`src/lib/calendar-event-contract.ts`)로 연 값과 보낸 값을 같은 규칙으로 읽어 비교해 고친 칸만 patch로 쓴다(2026-11-14 사용자 결정: 손대지 않은 칸은 그 사이 관리자가 옮긴 시간·동기화 결과를 덮지 않고, 같은 칸은 나중 저장이 이긴다). 시작·종료 시간은 한 칸처럼 묶어, 둘 중 하나라도 연 값과 다르면 보낸 시작·종료를 함께 쓴다(그 사이 옮긴 다른 쪽과 섞여 누구도 고르지 않은 범위나 범위 오류가 생기지 않게). 연 값을 읽을 수 없는 칸은 고친 칸으로 보고, `opened.startTime`이 없는 이전 화면의 요청은 보낸 값 전체를 쓴다. 고친 칸이 없으면 쓰지 않고 지금 값을 돌려준다. 읽기 전에 지워진 일정은 "일정을 찾을 수 없거나 권한이 없습니다."이고, 갱신은 같은 owner 조건의 `UPDATE … RETURNING`이라 읽은 뒤 저장 직전에 지워져 0행이면 "일정을 찾을 수 없습니다."를 돌려준다(`moveCalendarEvent`도 같은 경로).

통합 항목은 raw `id`를 route 진입에 유지하면서 `<source kind>:<entity>:<id>` 형식의 UI key를 별도로 사용한다. `calendar_events`와 `lessons`, 외부 공개 캘린더 사이에는 안정적인 연결 키가 없으므로 같은 시각이나 제목만으로 dedupe하지 않으며, 서로 다른 행을 모두 표시한다. source kind는 `PORTAL`, `GOOGLE_CALENDAR`, `ICLOUD_CALENDAR`이고 entity는 내부 항목 또는 `EXTERNAL_CALENDAR_EVENT`다. 학생 스페이스 label은 display name을 trim해 우선 사용하고 비어 있으면 email을 사용한다.

학생은 하나의 전용 Google 또는 iCloud iCal 레슨 캘린더를 읽기 전용으로 연결할 수 있다. Google은 공개 주소(`/calendar/ical/<id>/public/basic.ics`)와 비공개 Secret 주소(`/private-<token>/basic.ics`)를 모두 받고, 비공개 주소는 이름만 "Google 비공개 레슨 캘린더"로 나눌 뿐 같은 암호화 저장·원문 비반환을 따른다. 그 밖의 경로·query·hash는 거부한다. iCloud는 `p<N>-caldav.icloud.com/published/2/…` 공개 주소만 받는다. 학생의 외부 일정은 관리자의 그 학생 캘린더에도 보인다. 제공자는 별도 선택 없이 붙여 넣은 주소의 host로 판별하고, 주소 형식 위반은 구체적인 안내로, 읽기·파싱 실패와 암호화 key 미설정은 원문 없는 고정 안내로 구분해 돌려준다. 거부된 주소는 form에 남아 바로 고칠 수 있다. 구독 URL은 `external_calendar_subscriptions`에 AES-256-GCM과 학생·provider AAD로 암호화해 저장하며, 조회 action과 UI에는 provider·label·연결 여부만 반환한다. fetch는 허용 host/path, HTTPS, redirect 거부, 5초 timeout, 1 MiB streaming 상한과 VCALENDAR 검증을 거친다. 파서는 `ical.js`로 반복·EXDATE·override·취소·all-day를 bounded window의 read-only `EVENT`/`LESSON`으로 정규화한다. 외부 fetch 또는 복호화가 실패해도 내부 일정만 반환한다.

학생과 관리자 포탈은 공통 앱 셸(`AppShell`·`AppSidebar`: 넓은 화면 240px 사이드바, 좁은 화면 52px 위쪽 막대와 메뉴 서랍, 계정 … 메뉴)과 `PortalShell`을 사용한다. 위쪽 막대의 제목·뒤로·주 행동은 `resolveMobileTopBar`가 주소에서 정하고 화면이 `MobileTopBar`로 덮어쓴다. section 선택은 역할별 local storage key에 편의 상태로 저장한다. root skip link와 main landmark, dashboard loading/error boundary를 공통 shell 경계로 둔다. 학생 roster는 mobile label-value list와 desktop table을 분리하고 desktop 확장은 실제 button으로 조작한다.

노트 탐색과 작성은 분리한다. 학생은 `/dashboard/student/notes`, 관리자는 학생별 `/dashboard/admin/students/[id]/notes`에서 제목·노트 날짜·작성자·평문 미리보기·최근 변경 시각과 노트 열기 링크를 확인한다. 목록은 저장 HTML을 직접 렌더하지 않는다. 캘린더의 노트 추가는 역할별 전체 화면 작성 URL에 선택한 엄격한 `YYYY-MM-DD`, 빠른 입력 제목(노트 제목 한도까지)과 내부 `returnTo`만 전달한다. 잘못된 날짜는 KST 오늘로 대체하고, 복원한 초안이 있으면 초안의 제목·날짜가 URL 기본값보다 우선한다. URL 기본값만 채워진 화면은 초안으로 저장하지 않는다. 노트 목록(`NotesDatabase`)은 표/목록 보기 선택을 계정별 `portal:notesView:<id>`에 저장하고 계정 정리에서 함께 지운다.

학생이 읽기 전용 노트를 열면 `LiveNoteArticle`과 `ReadOnlyNoteBody`가 저장된 내용을 먼저 보여 주고 같은 공동 편집 room에 읽기 토큰으로 연결한다. 학생 홈·학생 노트·관리자 학생별 노트·관리자 전체 노트에서 학생 한 명을 고른 경우에는 해당 학생의 `notify:student-notes:<studentId>` 알림을 받는다. 관리자 전체 노트에서 학생을 고르지 않으면 구독하지 않는다. `RouteAutoRefresh`는 보이는 목록에서 30초마다, 창 복귀(focus·visibilitychange, 최소 간격 2초) 때, 뒤로/앞으로 복귀와 bfcache 복원 때 화면을 다시 받는다. 입력 중이거나 제출 중인 폼이 있으면 주기 재조회를 건너뛰고 알림에 따른 갱신은 미룬다. 학생 홈의 알림 연결이 유지되면 주기 재조회 간격은 5분이다. 관리자 홈 캘린더는 `useHistoryReturn`으로 선택 학생의 내부 일정을 다시 받고 외부 캘린더 항목은 유지한다.

디깅 보드는 같은 column·track 데이터를 768px 미만에서 label-value record list로, 그 이상에서 TanStack Table 기반 data grid로 표시한다. 두 표현은 같은 edit cell과 server action을 사용한다. 학생은 `/dashboard/student/digging`에서 편집하고 관리자는 학생 상세의 디깅 탭에서 보드를 읽기 전용으로 본다(플레이리스트와 아티스트·레이블은 관리자도 쓴다). 보드 위 플레이리스트 목록(`PlaylistSection`, `src/lib/actions/digging-playlists.ts`)은 `digging_playlists`를 쓴다. 링크는 `normalizeDiggingPlaylistUrl`(`src/lib/digging-contract.ts`)이 파싱 전 원본 authority의 포트·제어 문자까지 거부하고 Beatport 공유·SoundCloud 세트만 query·hash 없이 정규화한다(host만 소문자, 비공개 `s-` 토큰 보존). 읽기·쓰기 모두 대상 학생 id를 첫 인자로 받아 `requireStudentOwnerOrAdmin`(학생 본인 또는 관리자, 대상은 활성 student)으로 확인한다. 관리자 쓰기는 2026-10-30 사용자 결정에 따른 소유권 예외이며 디깅 track·column action은 학생 본인만 쓴다. 모든 SELECT·UPDATE·DELETE WHERE에 대상 학생 user id를 둬 다른 학생의 행 id를 섞어 보내도 찾을 수 없음으로 끝난다. 수정은 화면이 읽은 `updatedAt`(ms, 필수 — 없거나 유한한 숫자가 아니면 충돌로 거부)을 비교한 뒤 UPDATE WHERE에도 읽은 값을 조건으로 걸고, 0행이면 행이 남아 있을 때 충돌 안내(새로고침), 없으면 찾을 수 없음으로 돌려준다. 쓰기 뒤 학생 디깅·학생 홈·관리자 학생 상세 경로를 다시 검증한다. 학생당 100개 상한은 조건부 `INSERT … SELECT … WHERE count < 100`, 중복은 UNIQUE(`user_id`, `url`) 위반을 같은 안내로 바꾼다. SoundCloud는 제목이 비었을 때만 `fetchSoundCloudPlaylistTitle`(고정 oEmbed 주소, 5초·256KB·허용 host redirect)로 제목을 채우고 실패해도 저장한다. Beatport는 외부 요청을 하지 않는다. 폼은 입력이 바뀐 채 Esc·취소하거나 다른 줄 수정으로 전환하면 확인 패널, 새로고침·탭 닫기는 `beforeunload`로 묻는다(앱 안 링크 이동은 막지 않는다). 셀은 값이 바뀐 경우에만 저장하고, 비운 숫자·별점은 0이 아닌 빈 값으로 저장한다. 컬럼을 지우면 같은 batch에서 그 학생 트랙의 `values`에서 그 컬럼 key도 뺀다(`json_remove`, 2026-11-21). 남겨 두면 다시 표시할 수 없는 값이 트랙 입력 크기 상한(32KiB)을 차지한다. 기본 컬럼은 지울 수 없고 값도 남으며, JSON이 깨진 행과 다른 학생의 트랙은 건드리지 않는다. 그 전에 지운 컬럼의 값은 그대로 남아 있다(일괄 정리는 하지 않았다). 칸 저장 UPDATE는 쓰는 순간에도 그 컬럼이 남아 있어야 하므로(`EXISTS`), 읽은 뒤 다른 탭이 지운 컬럼의 값을 되살리지 않고 찾을 수 없음으로 끝난다. 새 트랙 만들기가 컬럼 삭제와 겹치면 그 값이 남을 수 있다. 표 스크롤 칸은 `relative`라 머리칸의 sr-only 글자가 페이지 폭을 넓히지 않는다. 표 칸의 카멜롯 키판(`CamelotPicker` table variant)은 화면 기준 `fixed`로 버튼 아래(공간이 모자라면 위)에 화면 가장자리 8px 안으로 놓이고, 화면 크기 변경·스크롤(capture) 때 다시 놓인다. 대화상자 안 자체 팝업은 열린 동안 `data-escape-layer="open"`을 두고, `DialogContent`는 `isEscapeForOpenLayer`(`src/components/ui/escape-layer.ts`)로 Esc 대상이 팝업 안이거나 같은 대화상자(초점이 어느 대화상자에도 없으면 Esc를 받은 대화상자) 안에 열린 팝업이 있으면 닫지 않는다. 팝업은 document에서 Esc를 받아 스스로 닫는다. 컬럼 변경 뒤에는 전체 새로고침 대신 server component만 다시 받는다.

아티스트 · 레이블(FR-052, `0049_digging_names`)은 학생 보드, 관리자 학생 상세, 수강 종료 기록이 `DiggingTabs`(`트랙 | 아티스트 | 레이블`)와 `NameSection`을 공유한다. 두 이름 탭은 `useDiggingNames` 상태 하나를 함께 쓴다. 세 칸은 `forceMount`로 계속 그리고 숨긴다. 선택은 `?dig=artist|label`(없거나 모르는 값은 트랙, 상위 `?tab=`과 별개)에 `history.replaceState(null, …)`(작업 탭에서는 `updateHref`)로 남긴다. 작업 탭의 기기 저장은 `dig`를 담지 않아 저장된 작업 탭을 복원하면 트랙 탭이다. 저장하지 못한 입력은 `useMarkUnsaved`가 탭 이름에 알린다. `src/lib/actions/digging-names.ts`는 활성 학생 본인과 관리자만 허용하고, 학생 ID와 행 ID 및 읽은 `updated_at`을 함께 비교해 수정·삭제한다. 이름은 공백을 한 칸으로 정리해 1~200자로 저장하고 소문자 키를 만들어 `(user_id, kind, name_key)`로 중복을 막는다. 추가와 복원 모두 INSERT 안에서 학생별 합계 100개를 제한한다. 링크는 자격 증명과 명시한 포트가 없는 HTTPS만 2,048자까지 받고 외부 요청 없이 새 창으로 연다. 메모는 2,000자까지다. 날짜는 2000-01-01부터 오늘(KST)까지다.

탭 전환은 받은 목록에서 처리하고 변경은 먼저 화면에 반영한 뒤 실패한 행만 원복한다. 짧은 폼에 초안을 보관하지 않는다. 업무함과 관리자 디깅은 `DIGGING_DAY_ACTIVITY_SQL`에서 트랙과 두 목록의 활동을 학생·날짜별로 합산한다. 통합 캘린더는 계속 트랙만 표시한다. 학생 삭제 가능 판정에 포함하고, 수강 종료 시 보존하며 계정 삭제 시 같은 트랜잭션에서 지운다.

플레이리스트 트랙 가져오기(2026-11-21 사용자 결정): 학생 디깅 화면은 `StudentDiggingWorkspace`가 트랙 목록을 들고 `PlaylistSection`(`trackImport`)과 `DiggingBoard`(`tracksState`)에 같이 넘긴다. 관리자 학생 상세에는 `trackImport`가 없어 버튼도 없다. 줄의 "트랙 가져오기"는 `PlaylistTrackImport`를 연다. SoundCloud는 `readSoundCloudPlaylistSounds`가 공식 위젯(`w.soundcloud.com/player/api.js`)을 화면 밖 iframe으로 열어 `getSounds()`를 읽는다. 위젯은 전체 곡 수만큼 항목을 주지만 제목·링크는 READY 뒤 몇 초에 걸쳐 앞 20곡 정도만 채우므로, 채워진 곡이 20곡(또는 전체)에 닿거나 8초가 지날 때까지 0.5초마다 다시 읽는다. 읽지 못하면 붙여넣기로 안내한다. Beatport는 외부 요청 없이 붙여넣기만 받는다. 후보 정리와 중복 판정은 `src/lib/digging-import.ts` 한 곳이다: SoundCloud 제목이 '아티스트 - 제목'(공백 둘레의 -, –, —)이면 나누고, 아니면 발매 정보 아티스트, 그다음 올린 사람 이름을 쓴다. 링크는 https만, 호스트 소문자, 쿼리·조각·끝 슬래시를 뗀다. 붙여넣기는 한 줄에 한 곡으로 빈 줄을 제외하고 200곡을 넘기면 첫 초과 줄과 초과 곡 수를 알리고 추가를 막는다. 보드에 있는 곡은 링크(링크가 없는 줄은 트랙명·아티스트, 대소문자·공백 무시)로 찾아 고를 수 없게 한다. 같은 목록 안의 같은 곡은 한 번만 보인다. 서버 `importDiggingTracks`는 학생 본인 세션만 받고 한 번에 220곡까지, 기본 트랙명·아티스트 글자 칸과 대표 링크 칸에 값을 넣는다. 기본 글자 칸을 개명하면 `options`에 기존 역할을 남긴다. 과거에 개명한 두 칸을 구분할 수 없거나 넣을 글자 칸이 없으면 거절한다. 허용 링크(`isAllowedDiggingLinkUrl`)가 아닌 항목이 하나라도 있으면 아무것도 넣지 않는다. 보드 기존 곡과 같은 batch 안 중복은 건너뛰고 수를 돌려준다. D1 bind 100개 상한에 맞춰 25행씩 나눈 INSERT를 한 batch(`executeDocumentStatementsAtomically`)로 넣는다. 화면은 돌려받은 트랙을 보드 맨 위에 놓는다. 중복을 확인한 학생의 트랙 수와 각 행의 링크·값을 같은 배치에서 대조하고 바뀌면 추가를 중단한다. 붙여 넣은 글이 있으면 새로고침·탭 닫기는 브라우저 확인으로, 칸 닫기(닫기·토글·Esc), 다른 줄의 가져오기 열기와 그 줄 수정 열기는 `PlaylistSection`의 버림 확인(`DiscardConfirmPanel`, 취소 우선)으로 막는다.

## 데이터 모델과 저장소

`src/db/schema.ts`의 주요 table:

- 사용자·수업: `profiles`, `curriculums`, `lessons`, `external_calendar_subscriptions`
- 과제·피드백: `assignment_tasks`, `assignment_recurrences`, `assignments`, `feedbacks`
- 공용 가이드: `guide_pages`, `guide_assets`, `qna_guide_anchors`, 학생별 열람 권한 `guide_access`, `guide_access_pages`
- 캘린더 양방향 동기화: `calendar_connections`, `calendar_mappings`, `calendar_sync_links`, `calendar_remote_series`(예정: `calendar_push_channels`)
- 콘텐츠: `categories`, `posts`, `post_revisions`, `comments`
- 개인 학습 기록: `private_notes`, `private_note_revisions`, `note_views`(학생별 마지막 열람, 0044, 관리자만 읽음), `calendar_events`
- 관리자 수업 메모: `instructor_memos`(학생별 `note_id`·`memo_date` NULL 하나·노트별 하나·학생 날짜별 하나(`memo_date`, 0043), version), `instructor_memo_revisions`(10분 묶음, 90일·200칸)
- 문서 연속성: `document_operation_ledger`, `document_tombstones`, `document_batch_abort_guard`, `document_server_drafts`, `document_server_draft_operations`
- 미디어 수명주기: `media_objects`, `media_deletion_outbox`
- 개인정보 수명주기: `account_deletion_jobs`, `account_cleanup_tokens`, `calendar_feed_tokens`
- 디깅: `digging_columns`, `digging_tracks`, `digging_playlists`, `digging_names` (트랙의 칸 값은 `digging_tracks.values` JSON 하나다. `updateDiggingTrackValue`는 읽은 `values`가 그대로일 때만 쓰고 달라졌으면 다시 읽어 최대 4번 시도해, 두 탭이 서로 다른 칸을 동시에 고쳐도 한쪽 값이 지워지지 않는다, 2026-11-14. 열 추가(`addDiggingColumn`)는 개수 상한 32와 다음 `sort_order`를 INSERT 한 문장에서 확인해 동시에 추가해도 상한을 넘거나 같은 순서를 받지 않는다)
- Q&A: `qna_threads`, `qna_thread_events`, `qna_replies`
- 공동 편집 room 저장소(D1 아님): Durable Object SQLite의 `room_meta`(generation·seq·changedAt·seeded·draft operationId), `room_blob`(저장 표지·복원 기록 `restoreBase`·`restoreMeta` 등 큰 값), `room_snapshot`(1MB 이하 chunk), `room_updates`(update log). D1 schema·migration 변경은 없다. 위 표는 DO가 처음 쓸 때 스스로 만들며 별도 migration이 없고, 조용한 소켓 정리에 DO alarm을 쓴다

Cloudflare binding:

| Binding | Resource | 용도 |
|---|---|---|
| `DB` | D1 database | 포탈 데이터 |
| `BUCKET` | R2 bucket | 미디어 저장 |
| `ASSETS` | OpenNext assets | 정적 asset |
| `DOC_ROOMS` | Durable Object namespace(`DocumentRoom`, SQLite) | 문서별 실시간 공동 편집 room. `wrangler.toml`·`wrangler.scheduled.toml`의 `[[migrations]] tag="v1-document-rooms"`가 `new_sqlite_classes`로 만든다 |

Migration SQL은 `drizzle/`, Drizzle metadata는 `drizzle/meta/`에 둔다. Wrangler는 SQL 파일명과 D1의 적용 이력을 기준으로 migration을 실행하고, Drizzle metadata는 다음 schema diff 생성 기준으로 사용한다. SQL·journal·snapshot은 `0000~0049`까지 대응한다. `npm run db:check`는 empty replay와 current schema/latest snapshot의 column·FK·index뿐 아니라 문서·미디어·개인정보·외부 캘린더 구독 CHECK·FK·unique index, 불변·부활·교체 우회 방지 probe, `0007` fixture upgrade·inbound FK preflight, `0008→0009` account cascade, 기존 게시물·Q&A의 `0009→0010`, 기존 URL을 보존하는 `0010→0011`, populated `0011→0012` 개인정보, `0012→0013` 외부 캘린더, `0013→0014` 본문 이미지, 기존 제출·피드백을 보존하는 `0014→0015` 과제 출제, 서버 초안 trigger를 다시 만드는 `0015→0016` 가이드, 추가만 하는 `0016→0017` 캘린더 동기화, 알림 채널을 더하는 `0017→0018` upgrade를 검사한다. 이 체인은 저장소의 schema 계약이며 persistent local·remote D1의 현재 적용 이력을 뜻하지 않는다. 환경별 실제 적용 목록과 pending 범위는 [운영 상태 확인 기준](./DEPLOYMENT.md#운영-상태-확인-기준)으로 확인한다. 외부 캘린더 코드의 promotion에는 대상 D1의 `0013`, 본문 이미지·Worker 업로드 코드에는 `0014`, 과제 출제·정기 과제에는 `0015`, 가이드에는 `0016`, 캘린더 양방향 동기화에는 `0017`, Google 변경 알림에는 `0018`이 필요하다. `0019~0028`(디깅 플레이리스트·시점 댓글·노트 이력 정리·비밀 메모·믹스셋 분석·푸시 구독·끈 알림 종류·과제 확인 시각·목록 index·가이드 열람 권한)이 각각 코드보다 먼저 필요한지와 적용 순서는 [배포 가이드](./DEPLOYMENT.md)의 전환 gate 항목을 따른다(`0028`은 코드보다 먼저 적용한다).

신규 업로드는 사용자에게 노출된 `media-upload/` staging key로만 PUT하고, 서버가 size·Content-Type metadata·ETag를 확인한 뒤 사용자에게 공개되지 않은 별도 `media/` final key로 봉인한다. D1의 `SEALING` lease가 봉인과 삭제를 직렬화하며, 결과를 잃은 Copy는 복구 유예 뒤 final 삭제 outbox가 다시 정리한다. 문서에는 object ID와 `/api/media/{id}`만 저장하고, 게시물과 Q&A의 원자 생성·purge transaction이 registry claim과 R2 삭제 의도를 함께 commit한다. R2 삭제는 lease·지수 backoff를 사용하는 durable outbox로 재시도한다.

Q&A 답글 첨부는 원래 파일 이름을 저장하지 않는다. 스레드를 읽을 때 `withQnaAttachmentKinds`(`src/lib/qna-attachment-kinds.ts`)가 media MIME에서 표시 종류(`attachmentKind`: image·audio·video·file)와 짧은 형식 이름(`attachmentFormat`: MP3·WAV·FLAC·AIFF·M4A·OGG·MP4·WebM·PNG·JPG·GIF·WebP, `mediaAttachmentFormatLabel`)만 계산해 넘기고 MIME 자체는 넘기지 않는다. 이미지가 아닌 첨부 칩은 "첨부 파일 · MP3"처럼 보이고, 형식을 모르면 확장자가 있는 옛 파일 이름, 그것도 없으면 "첨부 파일"만 보인다(2026-11-21, 그 전에는 media id가 이름처럼 보였다).

본문 편집기(`FullEditor`)의 `transformPasted`는 붙여넣은 조각에서 `data:` 주소의 이미지 node를 빼고(`src/components/editor/pasted-data-images.ts`, 빈 부모는 schema 기본 내용으로 채운다) 그 내용을 파일로 바꿔 버튼·끌어 놓기와 같은 업로드 경로(`useEditorImageUpload`의 `source: "pasted"`, 거부·실패 문구만 다르다)로 올린다. 올라간 이미지는 선택 위치 뒤에 들어가고, 넣은 뒤 선택된 채로 두지 않고 커서를 그 바로 뒤 글 자리로 옮긴다(`src/components/editor/cursor-after-inserted-node.ts`). 바로 뒤가 글 블록이면 그 맨 앞이고, 표·목록·다른 이미지이거나 아무것도 없으면 그 자리에 빈 문단을 만든다(표의 첫 칸이나 먼 문단으로 건너뛰지 않는다). 선택된 채면 이어서 친 글자가 이미지를 지우기 때문이다. 버튼·끌어 놓기·붙여넣기로 올린 이미지와 삽입 패널에서 주소로 넣는 이미지·YouTube 영상 모두 같다(2026-11-21, 그 전에는 붙여넣은 이미지만). 형식·크기 거부와 업로드 실패는 장수를 세어 알림 줄에 낸다. 편집기 안에서 끌어 옮기는 조각은 그대로 둔다(2026-11-14).

클라이언트 업로드는 목적·초안 operation과 개별 요청에 귀속된다. 실제 화면에 반영된 문맥 변경이나 unmount는 진행 중 PUT을 중단하고, 이후 도착한 발급·완료 응답, 진행률·오류·busy 해제를 새 초안에 전달하지 않는다. 아직 반영되지 않은 transition 렌더는 현재 업로드를 취소하지 않는다. 오래된 발급 객체의 정리는 기존 owner 검증과 outbox 정책을 따른다.

예약 정리 source는 OpenNext application fetch를 유지한 custom Worker entry에 `scheduled` handler를 추가한다. request AsyncLocalStorage에 의존하지 않고 event의 D1·R2 binding을 직접 주입하며, 30일이 지난 계정 raw ID alias, 만료 미귀속 media enqueue, 기존 R2 deletion outbox를 작은 순차 batch로 처리한다. soft time budget은 처리 중인 transaction이나 R2 요청을 취소하지 않고 다음 작업 claim만 멈춘다. 로그는 처리 건수·backlog·stage 상태만 포함하며 계정 ID, object key, digest와 예외 원문을 기록하지 않는다. `wrangler.scheduled.toml`에는 Cron trigger와 route를 넣지 않고 원격 운영 trigger를 별도로 관리한다. handler 구현과 원격 trigger 활성 상태는 별도로 확인한다. 운영 수용에는 활성 target version의 실제 scheduled invocation, backlog·실패와 alert 증거가 필요하다.

## 인증과 권한

- 로그인 form은 `loginWithCredentials` server action의 상태로 실패를 돌려받아 입력한 이메일·'로그인 유지' 선택과 middleware가 넘긴 `callbackUrl`을 유지하고 비밀번호 입력으로 초점을 옮긴다. 이동 주소의 same-origin 확인은 NextAuth redirect callback이 수행한다. NextAuth가 직접 붙인 `?error=` query는 고정 안내로만 바꿔 표시한다.
- credentials provider는 email/password와 bcrypt hash를 비교한다. 로그인 이메일은 앞뒤 공백을 무시하고, 정확히 일치하는 계정이 없을 때만 대소문자만 다른 계정이 하나인 경우를 같은 계정으로 본다. 관리자가 만드는 학생 이메일은 소문자로 저장하고 대소문자만 다른 중복을 거부한다. 같은 이메일을 동시에 만들어 선검사를 둘 다 지나면 DB(INSERT trigger `PROFILE_DUPLICATE`·unique index)가 막고, `createStudent`는 그 오류를 같은 중복 안내로 돌려준다(`db-errors.ts`). 계정이 없거나 아직 가입 링크 상태여도 버려진 무작위 값의 hash와 같은 cost로 한 번 비교해, 응답 시간으로 가입된 이메일을 가려내기 어렵게 한다(`verifyStoredPassword`, 2026-11-14).
- 한 server component 렌더 안의 layout·page·query는 React `cache`로 active session 확인을 한 번만 수행한다. server action·route handler 호출은 렌더 범위 밖이므로 매번 JWT와 profile을 다시 검증한다. 확인 한 번은 profile 행을 한 번만 읽는다: `auth()`의 JWT 갱신이 DB에서 읽어 생존·지문을 확인한 profile을 `verified-session-profile.ts`(AsyncLocalStorage)로 같은 호출의 session gate(`resolveSignedInSession`)에 넘기고, gate는 그 값의 id가 session 대상과 같을 때만 쓴다. 갱신이 넘긴 값이 없거나 대상이 다르면 gate가 DB에서 다시 읽는다. 값은 감싼 호출 안에서만 남아 요청·호출 사이에 공유되지 않는다(2026-11-14).
- 로그인 token은 비밀번호 hash의 SHA-256 지문(`credential-fingerprint`)에 결합한다. Node JWT callback은 매 갱신에서 profile의 현재 지문과 대조해 비밀번호가 바뀐 뒤 남은 다른 기기의 token을 거부하고, 지문 결합 이전에 발급된 token(지문 없음)도 거부한다(갱신마다 수명이 늘어 비밀번호 변경으로 끊을 수 없기 때문이다). 지문과 hash는 session 응답에 노출하지 않는다.
- `changeOwnPassword`는 현재 비밀번호를 bcrypt로 확인하고 읽은 hash가 그대로일 때만 새 hash를 저장하고 같은 batch에서 다른 기기의 `push_subscriptions` 행을 지운 뒤(화면이 보낸 이 기기 endpoint만 남긴다. `resetStudentPassword`는 모두 지운다), 새 비밀번호로 현재 기기의 session을 다시 발급한다. 재발급에 실패하면 변경 성공과 재로그인 필요를 함께 알린다.
- 관리자는 학생 비밀번호를 원하는 값으로 바꾸지 못하고 `resetStudentPassword`로 서버가 만든 60-bit 임시 비밀번호(`xxxx-xxxx-xxxx`)만 발급한다. `password_hash`에는 `temporary:` 표시를 붙인 bcrypt hash만 저장해(`src/lib/password-storage.ts`) schema 변경 없이 "변경 필요" 상태가 hash와 함께 바뀐다. 모든 비밀번호 확인은 `verifyStoredPassword`를 거친다.
- 임시 비밀번호 상태는 Node JWT callback이 매 갱신에서 현재 hash로 다시 판단해 `passwordChangeRequired` claim으로 싣는다. `getActiveAuthSession`·`requireAuth`는 이 session을 인증으로 승격하지 않아 모든 page·action·route가 거부하고, `/account/password` 화면과 `changeOwnPassword`만 `getSignedInSession`·`requireSignedInSession`으로 받는다. proxy는 같은 claim으로 화면 이동만 `/account/password`로 돌리고 login·API는 server gate에 맡긴다. 관리자가 임시 비밀번호로 학생 계정을 조용히 쓰려면 새 비밀번호를 정해야 하고, 그러면 학생 본인이 로그인하지 못해 드러난다.
- 학생 계정 생성은 비밀번호 대신 `invite:<만료 epoch 초>:<bcrypt>` 형식의 가입 링크 secret hash를 저장한다(`createStudent`, 7일). 링크는 `/invite#<학생 id>.<256-bit secret>`이고, `/invite` 화면이 `#` 뒤 token을 읽어 `getInviteStatus`·`completeInvite` server action 본문으로만 보낸다. `verifyStoredPassword`는 invite hash를 항상 거부해 링크 secret으로 로그인할 수 없다. `completeInvite`는 읽은 invite hash가 그대로일 때만 새 bcrypt hash로 바꿔 한 번만 쓰이게 하고, 새 비밀번호로 로그인을 발급한다. `reissueStudentInvite`는 아직 invite 상태인 학생만 다시 발급한다. 다른 계정으로 로그인한 상태의 `/invite`는 그 로그인을 덮어쓰지 않도록 로그아웃을 안내한다.
- 가입 링크 메일(2026-11-12): `createStudent`·`reissueStudentInvite`가 DB 저장 뒤 `sendInviteEmail`(`src/lib/invite-email.ts`)로 Cloudflare Email Service `send_email` binding `EMAIL`을 부른다. 보내는 주소 `no-reply@portal.stann.kr`(발송 도메인 `portal.stann.kr`, Cloudflare Email Sending — 받기용 apex `stann.kr` MX(Google Workspace)와 무관), Reply-To `portal@stann.kr`(Workspace 별칭, 2026-11-16), 링크 주소는 `AUTH_URL`. 결과는 `sent`·`failed`·`skipped`(binding 없음: 로컬 Node·테스트)이고 화면은 어느 경우든 링크를 한 번 보여 준다. 로그에는 받는 주소·링크를 남기지 않는다.
- 비밀번호를 확인하는 경계(credentials `authorize`, `changeOwnPassword`, 가입 링크 action, 계정 삭제)는 `isPasswordAttemptAllowed`로 `PASSWORD_ATTEMPT_RATE_LIMITER` binding(`<용도>:<CF-Connecting-IP>` key, 분당 10회)을 먼저 호출한다. 로그인은 `code=rate_limited`인 `CredentialsSignin`으로 거부하고 login form·`?error=…&code=` 화면이 같은 안내를 보인다. binding이 없는 local·test는 제한하지 않고, binding 호출 오류는 로그인 장애를 피하려고 통과시킨 뒤 오류만 기록한다.
- session의 `user.id`는 profile 조회의 시작점으로만 사용한다. Node auth의 JWT callback, `/api/auth/session`과 모든 server 인증 경계가 profile 존재와 DB의 최신 role을 다시 확인해 삭제된 JWT를 즉시 거부한다. JWT/session은 마지막 사용부터 28일(`AUTH_SESSION_MAX_AGE_SECONDS`) 유지해 raw subject ID의 30일 보존 경계보다 먼저 만료시킨다.
- 데이터 조회·변경 함수는 호출 화면에 의존하지 않고 role과 ownership을 자체 검증해야 한다.
- 공동 편집 권한은 `POST /api/collab/token` 한 곳에서 기존 규칙으로 판단한다(`src/lib/collab/authorize.ts`). 개인 노트 읽기·쓰기는 그 학생 본인·관리자(`resolveNoteAccess`·`canMutateNote`와 같음, 2026-11-23부터 Stann이 만든 노트도 학생이 쓴다), 그룹 노트는 관리자·지금 멤버이고 휴지통 노트는 거부한다. 새 노트는 `deriveCreationResourceId`로 만든 결정적 id가 아직 없고 actor가 그 학생 공간에 쓸 수 있을 때 쓰기 토큰을 준다. 가이드는 관리자만, 게시물은 작성자·관리자(휴지통 제외), 새 문서 draft(`draft:<post|qna-thread|qna-reply>:<owner>:<scope>`)는 소유자 본인만이며 답변은 스레드 접근 권한도 확인한다. 토큰은 `AUTH_SECRET`에서 파생한 key의 HMAC-SHA256 서명, 만료 60초, `{userId, mode, key}`에 lease 끝 `l`(150초)·발급 시각 `i`·lifecycle `e` claims를 더한 값이다. worker는 서명·만료·key만 보고 클라이언트가 보낸 `x-portal-collab-*` header를 버린 새 요청에 검증된 claims를 실어 room에 넘기며, room은 외부에서 `/reset`·`/epoch`에 닿을 수 없다(worker가 항상 `/connect`로 바꿈). Origin header가 있으면 같은 origin만 허용한다.
- 신규 캘린더 feed는 256-bit opaque token의 SHA-256 digest로 owner를 찾고 회전 시 이전 digest를 폐기한다. 관리자 학생 상세는 현재 v2 구독 URL의 마지막 발급 시각만 조회해 보여 주고(원문·digest는 반환하지 않음), 기존 URL이 있으면 교체 전에 취소 우선 확인을 거친다. URL 원문은 발급 직후 한 번만 표시한다. 기존 v1 URL은 active 학생 profile을 먼저 확인한 뒤 서명을 검증한다. `.ics`의 각 레슨은 레슨 ID 기반 고정 UID와 UTC 시작 시각을 사용하고, 예정 레슨이 없으면 일정 없는 빈 캘린더를 반환한다.
- 커뮤니티 멤버(2026-12-31 사용자 결정): `account_status = 'COMMUNITY'`, `role`은 student 그대로다. `requireAuth`·`getActiveAuthSession`은 멤버를 로그인 전처럼 거절하고, 멤버에게 여는 page·action·route만 `getPortalSession`·`requirePortalAuth`를 쓴다(기본 거절). 학생 대상 조건(`parseActiveProfile`, `student-status.ts`)에서는 수강 종료와 같이 빠진다. 지난 기록 `/dashboard/records`는 대상 id를 받지 않고 session의 본인 기록만 읽으며, 그룹 노트와 강사 메모는 나오지 않는다. 옛 Worker는 이 상태를 로그인 불가로 다루므로 되돌려도 권한이 넓어지지 않는다.
- 공지·설문의 받는 사람(`0058`, `posts.audience`·`surveys.audience`, `ALL`·`ENROLLED`): 읽기·첨부·멘션·안 읽은 수·대상 수·푸시가 모두 `community-audience.ts`의 판정을 쓴다. 푸시는 커뮤니티 출처를 넘긴 알림만 멤버에게 가고 나머지는 수강 중인 계정에게만 간다.
- 학생 수강 종료(보관, 2026-11-18): `profiles.account_status`(`0032`, ACTIVE·ARCHIVED, 기본 ACTIVE)와 `archived_at`. `parseActiveProfile`이 ACTIVE 아닌 계정을 fail-closed로 거르므로 로그인(`findActiveProfileByEmail`), JWT 갱신·session gate, `findStudentTarget`·`requireStudentTarget`, `listActiveStudentProfiles`, 캘린더 feed, 공동 편집 토큰이 같은 경계로 막힌다. 목록·숫자·선택지·알림·그룹·캘린더 동기화처럼 `profiles`를 직접 읽거나 다른 표의 학생 칸을 읽는 query는 `src/lib/student-status.ts`의 조건(`activeStudentProfileCondition`, 비상관 `NOT IN (… ARCHIVED)`의 `notArchivedStudentCondition`·`notArchivedStudentSql`, 직접 SQL용 `activeStudentSql`)을 쓴다. `archiveStudent`·`restoreStudent`(`src/lib/actions/students.ts`)는 관리자 전용 조건부 UPDATE(학생 role + 이전 상태)이고 아무 행도 지우지 않는다. 그룹 멤버 행은 남고 그룹 판정(`readLessonGroupMemberIds`·`readGroupMemberIds`·그룹 fan-out INSERT)에서만 빠지며, `saveLessonGroup`은 수강 종료한 멤버의 자리를 지우지 않는다. 캘린더 엔진은 매핑 학생이 ACTIVE가 아니면 `skipped: archived`로 건너뛰고 예약·채널 목록에서도 뺀다. 상태가 바뀌면 그 학생과 같은 그룹 멤버의 캘린더를 응답 뒤에 다시 맞춘다. 수강 종료 성공은 서버 redirect로 학생 목록에 가고, client는 이동 신호(`isNavigationSignal`)를 실패로 보지 않으며 목록 위 안내는 메모리 한 번짜리(`src/lib/flash-notice.ts`)다. 검증: `src/test/student-archive.integration.ts`(격리 D1), `portal-students-account.integration.tsx`의 수강 종료·복원 두 흐름, `db:check`의 `0031 → 0032` upgrade 검사.
- 수강 종료 때 예정 레슨(2026-11-20, 캔버스 UxReview1120Policies ⑨): `archiveStudent(studentId, deleteUpcomingLessons)`가 켜져 있으면 상태 UPDATE + sentinel과 같은 batch에서 지금 이후 그 학생 몫의 레슨만 지운다(`markLinksDeletedStatement` 뒤 `DELETE … scheduled_at >= now`, 그룹레슨의 다른 멤버 레슨은 남김). 상태가 이미 바뀌었으면 batch 전체가 되돌아간다. 원격 사본은 응답 뒤 엔진 모드 `pruneDeleted`(`engine.ts`·`sync-runner.ts`)로 지운다: DELETED link 가운데 로컬 행이 정말 없는 것만 원격에서 지우고, 수강 종료 학생의 매핑에서도 이 모드만 돈다. 로컬 행 확인은 id를 bind하지 않고 매핑의 link subquery로 한다(D1 문장당 bind 100개 상한). 응답 뒤 실행은 시간(4초)·건수(`CALENDAR_SYNC_MAX_REMOTE_WRITES` 60) 상한 안에서만 돌므로, 남은 몫은 예약 동기화가 이어서 지운다(2026-11-21): `listArchivedMappingIdsWithDeletedLinks`가 수강 종료한 학생의 매핑 가운데 DELETED link가 남은 것만 고르고 `runScheduledCalendarSync`가 같은 모드로 돈다(요약 log의 `pruned`는 이번에 정리를 끝낸 매핑 수, `prunePending`은 실행 뒤에도 DELETED link가 남은 매핑 수이며 동기화 개수에는 넣지 않는다. 둘 다 엔진 결과가 아니라 실행 뒤 남은 표시를 다시 읽어 센다. 상한·원격 실패·lease로 끝내지 못한 것, 시간 상한으로 시작하지 못한 것, 로컬 행이 남아 지우지 않는 표시가 `prunePending`에 든다. 남은 매핑은 다음 실행이 다시 돌고, 대상은 `updated_at`이 오래된 순서라 방금 실패한 매핑이 뒤로 간다). 원격 id가 없는 link의 원격 조회(`findByPortalRef`)는 쓰기 건수 상한에 들지 않으므로 시간 상한을 따로 확인한다. 확인 문구의 미리 보기와 개수는 학생 상세 레슨 목록의 "예정"과 같은 기준이다(`StudentArchiveControl`).
- 수강 종료한 학생 보기 전용 상세(2026-11-20, ⑩): `/dashboard/admin/students/archived/[id]`는 관리자만 열고 대상이 ARCHIVED일 때만 그린다(ACTIVE면 학생 상세로 redirect, 없으면 404). 읽기는 `src/lib/archived-student-records.ts`의 `loadArchivedStudentRecords`가 학생 대상 action(`requireStudentTarget`은 ARCHIVED를 거부)을 거치지 않고 관리자 확인 뒤 직접 읽는다: 개인 노트(`group_id IS NULL`, 휴지통 제외), 제출(`assignments` 행)과 피드백, Q&A(휴지통 제외)와 답변. 탭은 `?tab=` 링크이고 개수만 세 탭 모두 읽으며 본문은 고른 탭만 읽는다. 쓰기 경로는 없고 배너의 복원은 목록과 같은 `restoreStudent`다. Q&A 첨부 종류 판정은 `src/lib/qna-attachment-kinds.ts`로 Q&A 화면과 함께 쓴다. 검증: `student-archive.integration.ts`(관리자만·수강 종료한 학생만·그 학생의 개인 기록만), `portal-students-account.integration.tsx`(이름 링크·펼침·복원 이동).
- 관리자의 학생 삭제(2026-11-18): 가입 전·기록 없는 학생만. 조건은 `src/lib/student-deletion.ts` 한 곳(`deletableStudentSql`: `activeStudentSql` + `invite:` hash + 그룹 자리 없음 + 기록 칸 전부 없음)에 두고 판정 read(`readStudentDeletionState`)와 삭제 batch가 같이 쓴다. 기록 칸 목록은 학생 id를 담을 수 있는 모든 칸이며 `student-deletion.test.ts`가 migration을 적용한 schema의 profiles FK·사람 칸과 대조해 새 칸이 분류되지 않으면 실패한다. `deletePristineStudentAtomically`(`account-privacy-atomic.ts`)는 맨 앞에 조건이 거짓이면 `document_batch_abort_guard`로 batch 전체를 되돌리는 INSERT를 두고, 학생 본인 탈퇴의 `accountDeletionStatements`를 무작위 EPHEMERAL digest로 이어 `profiles` 삭제 trigger 계약(ERASING job)을 그대로 지킨다. 영수증은 ERASED로 남고 `processDueAccountRawIdErasures`가 30일 뒤 id를 가린다. 함께 지워지는 것은 FK CASCADE인 `calendar_feed_tokens`·`guide_access(_pages)`·`push_subscriptions`·`push_muted_categories`뿐이다. `deleteStudent` action은 관리자 전용이며 경쟁으로 조건이 깨지면 NOT_DELETABLE로 알린다.
- 학생 계정 삭제는 현재 비밀번호, persistent 또는 memory-only 기기 digest와 UUID operation을 요구한다. persistent token은 삭제 batch에서 모두 job에 결합하고 memory-only digest는 cleanup token quota를 소비하지 않는 job initiating receipt로 기록한다. job·profile 삭제는 함께 commit하거나 rollback하며, admin 삭제는 이 흐름에서 거부한다.
- rich text는 HTML5 AST를 새 안전 트리로 복사하는 tag·속성·URL allowlist로 서버 저장과 렌더 경계에서 sanitize한다. DOM emulation 없이 Node·browser·Worker에서 같은 동기 결과를 사용한다.
- Q&A 상태 변경은 관리자 역할과 허용된 `OPEN`, `ANSWERED`, `CLOSED` 값인지 함께 검증한다.

### 학생 시선으로 보기 (2026-12-29, FR-053)

- 상태는 그 탭의 주소 `?viewAs=<학생 id>`뿐이다. cookie·저장소에 두지 않아 다른 탭에 번지지 않는다.
- 판정은 `src/lib/auth-guard.ts`의 `resolveStudentView` 한 곳이다. 실제 session을 DB에서 확인한 뒤 관리자일 때만 표시를 읽고, ACTIVE 학생이면 그 학생의 `student` session에 `studentView: true`를 붙인다. 관리자가 아니면 표시를 무시한다. 학생이 없거나 수강 종료면 session은 null이고 화면은 `StudentViewEnded`다.
- 표시는 셋이다: 주소(proxy가 `x-portal-student-view-url`로 옮기며, 밖에서 온 같은 이름의 header는 지운다), 보기 탭의 `fetch`가 붙이는 `x-portal-student-view`, 같은 origin Referer의 `viewAs`. 하나라도 있으면 보기 전용이고 서로 다르면 거절한다. header는 권한을 좁히기만 하므로 위조해도 얻는 것이 없다.
- 쓰기 차단은 실행 직전에 이 요청의 header로 다시 판정한다(`src/lib/request-write-gate.ts`). `createDbContext()`의 D1(`src/db/read-only-gate.ts`: 읽기 문장(SELECT·VALUES·EXPLAIN) 외 전부. PRAGMA는 읽기도 막는다. `batch`·`exec`·`withSession` 포함), R2 쓰기, 공동 편집 room 변경, 푸시, 메일, 외부 캘린더 호출이 거친다. 요청 사이에 나누는 상태가 없어 같은 isolate의 다른 요청은 영향을 받지 않는다. 새 쓰기 경로는 이 binding을 그대로 쓰면 되고, 새 binding을 더하면 gate도 더한다.
- action은 자동 기록이면 조용히 끝내고, 누른 저장이면 `STUDENT_VIEW_WRITE_MESSAGE`를 돌려준다. 던져진 거절은 digest `STUDENT_VIEW_READ_ONLY`로 띠가 알린다. 화면을 그릴 때의 회차 만들기·디깅 기본 열·외부 동기화는 건너뛴다.
- 공동 편집 token은 `{ collab: false, mode: "read" }`이고 room을 읽지도 고치지도 않는다.
- 보기 탭은 `src/components/student-view/tab-isolation.ts`가 문서 전체를 격리한다: 저장소 쓰기는 메모리에만 두고, IndexedDB를 열지 않고, 모든 같은 origin 요청에 표시를 붙인다. 작업 탭·나란히 보기·미리 받기·계정 경계는 띄우지 않는다. 켜기·학생 바꾸기·돌아가기는 Referer 없는 전체 문서 이동이다.
- 앱 안 링크는 `next/link` 대신 `@/components/ui/app-link`를 쓴다. 표시가 빠진 화면 요청은 proxy가 307로 다시 붙인다.
- 서버 page·layout의 이동은 `redirect` 대신 `return redirectPage(...)`(`src/components/student-view/redirect-page.tsx`)를 쓴다. 보기 요청이면 도착지에 `viewAs`를 이어 붙이고, 보는 중에 학생이 없어졌으면 이동하지 않고 그 자리에서 `StudentViewEnded`로 닫는다. server action의 `redirect`는 보기 요청이 그 앞에서 거절되므로 그대로 쓴다. `check:ui`가 두 규칙을 막는다.

## 문서 작성과 연속성

- `FullEditor`는 Tiptap 기반 block·inline 서식, slash command, 링크·이미지·YouTube 삽입 panel, Markdown 전환과 실행 취소를 제공한다. 저장 단축키는 editor 안에 한정하지 않고 상위 form 전체에서 처리한다.
- 저장된 rich text는 `RichTextContent`와 공통 `.rich-text` 스타일로 렌더한다. 서버 저장 전에 sanitize하고 YouTube는 privacy-enhanced embed만 유지한다. 읽기 화면은 정화 뒤 `normalizeTaskItemsHtml`(`src/lib/task-item-html.ts`)로 `<label>`이 없는 체크 항목에 편집기와 같은 `<label><span></span></label>` + `<div>` 구조를 보충한다(정화 결과에 새 속성·태그 종류를 더하지 않고, 이미 정상이면 원문 그대로).
- 노트·가이드·게시물 수정·새 게시물·Q&A 질문(전체 화면·인라인/슬라이드)·Q&A 답변 편집기는 2026-11-01부터 로컬·계정 초안 대신 문서 room을 쓴다(아래 "실시간 공동 편집(2026-11-01)" 절). 이어지는 `useFormDraft`·서버 초안 동기화·선택창·복구본·제출 cutoff 항목은 이 편집기들이 더 이상 호출하지 않는 이전 계약이다. 서버 초안을 연결하던 클라이언트 hook(`useSyncedFormDraft`, `useDocumentServerDraftSync`)은 호출처가 없어 2026-11-13에 지웠고, 아래 서버 초안 항목은 남아 있는 server action과 저장 구조의 계약으로만 읽는다. 댓글·과제 피드백·자유 제출·플레이리스트 같은 문서 외 form의 로컬 초안(`useFormDraft`)과 이전 초안 보관함 표시에만 유효하다. 계정 초안 선택창과 "더 최신 서버본" 선택창은 없다.
- `useFormDraft`는 노트·게시물·Q&A의 작성자와 문서 문맥을 포함한 versioned local storage key를 사용한다. 각 저장은 raw hash에 결합된 불변 shadow를 canonical보다 먼저 기록하고, 다음 자기 shadow가 안전해진 뒤 이전 것을 정리한다. 저장·취소 없이 닫혔다 다시 마운트된 form은 이어받은 canonical과 raw가 같은 shadow(앞 인스턴스가 함께 쓴 것)를 자기 이전 shadow로 이어받아, 다음 자기 저장·폐기 때 함께 정리한다(그러지 않으면 아무도 지우지 않아 '복구 가능한 작성본'으로 남는다). 구버전 mutable shadow와 미래 storage version은 rolling client의 새 입력을 지울 수 있어 자동 물리 삭제하지 않는다. 미래 version canonical이 있으면 새 입력을 recovery로 격리하고 저장소 오류와 무관하게 서버 제출을 잠근다. 이미 확인한 잠금은 page session 동안 문서 key별로 기억하고, recovery 쓰기 실패 시 현재 화면본을 writer별 메모리 안전본으로 유지해 SPA 재진입과 이탈 경고 경로에 합류시킨다. 삭제 성공 뒤 현재 기기는 cleanup token 유무와 관계없이 raw ID를 저장하지 않는 durable terminal lock을 먼저 기록하고 owner allowlist를 직접 정리한다. 모든 draft·server queue writer가 lock을 재확인해 열린 탭의 늦은 재생성을 막으며, 저장소가 차단돼 완료를 증명할 수 없으면 자동 재시도를 주장하지 않고 브라우저 사이트 데이터의 수동 삭제를 안내한다.
- (이전 계약, 클라이언트 hook은 지움) 계정 초안은 같은 사용자·문서 key로 연결됐다. 서버는 최신 payload 하나와 단조 증가 `draft_version`, base resource revision, writer device ID를 30일 보존하고 UUIDv4 operation receipt로 응답 유실 재전송을 구분한다. 저장과 폐기는 기대 version이 맞을 때만 원자 처리하며 같은 payload의 저장은 version을 늘리지 않는다. profile 삭제는 초안 원문과 receipt를 함께 cascade한다. form이 `volatileKeys`로 지정한 휘발 필드(노트는 입력마다 바뀌는 `operationId`)는 비교 hash와 서버 payload에서 빼고 로컬 저장본에만 남겨, 두 기기의 같은 내용이 `synced`로 판정되면서 재진입 replay는 유지된다.
- 브라우저는 source별 최신 `UPSERT` 또는 `DISCARD` 의도 하나만 local storage queue에 남긴다. 같은 raw 재시도는 operation ID를 유지하고 내용·CAS 기준이 달라지면 새 operation으로 회전한다. 성공 응답은 보낸 raw가 아직 현재 queue일 때만 제거하며, 충돌 없는 전송 중 생긴 새 입력만 최신 서버 version으로 다시 기준을 잡는다. 30일이 지난 queue와 만료 서버본은 실행하지 않고 stale version의 자동 부활을 거부한다.
- 초기 확인, online·focus·storage event와 visible 상태의 주기 확인에서 다른 기기 최신본을 비교한다. payload가 다르면 선택창 직전에 form의 `classifyRemoteDraft`로 먼저 판정한다. 노트는 head가 있는 수정 모드에서만 서버본이 마지막 저장본 또는 현재 head와 같거나 `baseRevision`이 head version보다 오래되면 `"discard"`로 그 version·hash만 겨냥한 `DISCARD`를 큐에 넣고 선택창을 띄우지 않는다(다른 기기의 더 오래된 작성본은 그 기기 자신의 저장에서 VERSION_CONFLICT 대화로 보호된다). 사용자 선택과 자동 폐기는 `draftVersion:payloadHash` key로 기억해 같은 서버본을 다시 묻지 않으며, 자동 폐기를 이미 시도한 서버본이 또 보이면 사용자 선택으로 넘긴다. 자동 보존 판정은 기억하지 않고 매 평가마다 다시 판정한다(head가 제출·자동 저장으로 올라가면 같은 서버본도 폐기 대상이 된다). 남은 경우에만 로컬 원문과 queue를 보존하고 자동 병합 없이 계정 작성본 사용 또는 내 초안으로 계속을 선택한다. 선택 전 추가 입력은 로컬에만 보존하고 `UPSERT` 전송을 잠근다. 게시·저장 성공과 명시적 폐기는 `DISCARD`를 즉시 전송하고 실패 시 durable queue로 재시도한다. 저장 성공 정리와 명시 폐기는 제출 본문 hash에 더해 그때 전송 중이거나 이 탭이 큐에 넣은 `UPSERT`(큐는 같은 브라우저의 탭이 localStorage로 공유하므로 다른 탭이 넣은 항목은 제외) 본문 hash를 폐기 대상(`targetPayloadHashes`)에 넣고(늦게 반영된 이전 입력을 현재 version으로 다시 겨냥해 지운다), 그 operation ID를 `supersededOperationIds`로 함께 보낸다. 같은 브라우저의 탭은 기기 ID를 공유하므로 기기 ID로 삭제 범위를 넓히지 않고, 제출 응답을 기다리는 동안 이어 쓴 로컬 작성본이 있으면 제출 정리는 폐기를 큐에 넣지 않는다. 서버는 폐기 batch 전에 그 ID의 receipt를 `DISCARD`/`DISCARDED`로 "없을 때만" 선점해(fence) 늦게 도착한 같은 operation의 저장이 replay 불일치(`OPERATION_PAYLOAD_CONFLICT`)로 끝나 서버본을 되살리지 못하게 하고, 현재 서버본이 superseded `UPSERT`가 만든 행이고(같은 sourceKey receipt의 `result_version`·초 단위 시각 일치) 그 본문 hash가 폐기 대상에 있으면 version이 기대값과 달라도 CAS 거부 없이 폐기한다(version·시각만으로는 생성 operation을 증명할 수 없다: 폐기 뒤 같은 초에 다른 기기가 새 행 v1을 만들 수 있다). 남는 한계로 같은 초·같은 version에 같은 본문을 다시 쓴 다른 기기의 행은 폐기 의도에 포함해 지운다(본문이 같아 내용 손실은 없다). 이전 큐 항목의 `ownWriterDeviceId` 필드는 읽을 때 무시한다. request hash는 `supersededOperationIds`가 있을 때만 key로 append해 기존 receipt와 호환되며 migration은 없다.
- editor 입력 transaction은 문서 revision만 증가시키고 전체 HTML 직렬화는 200ms 정지, draft flush 또는 submit 경계까지 늦춘다. 연속 입력이 멈추지 않아도 첫 pending 뒤 최대 5초에 최신 snapshot을 checkpoint한다. 최신 HTML reader를 draft pending에 즉시 연결하고 revision별 결과를 cache해 마지막 입력을 잃지 않으면서 매 키 입력의 전체 문서 순회를 피한다. Markdown 전체 parse와 draft payload signature 계산도 같은 지연 경계를 사용한다.
- slash command 탐색은 커서 앞 검색어 최대 64자와 경계 문자만 읽어 단일 문단 전체를 매 transaction마다 순회하지 않는다.
- slash command 검색 결과는 맞는 정도 순으로 둔다(`filterEditorBlockCommands`): 이름·별칭과 같음, 이름·별칭의 앞부분, 이름·별칭의 중간, 설명에만 있음. 같은 정도면 목록 순서다. Enter가 맨 위 명령을 실행하므로 설명에만 맞는 명령이 위에 오지 않게 한다.
- slash command 메뉴의 키 처리(`BlockCommandMenu`, window capture)는 `isComposing`인 keydown에 반응하지 않는다. macOS Chrome은 조합 중 Enter·화살표를 keydown(조합 중) → 확정 → keydown 순서로 두 번 보내므로 둘째 keydown에서만 실행·이동한다. Safari는 확정 뒤 keydown 한 번을 keyCode 229·조합 아님으로 보내므로 keyCode 229는 거르지 않는다. 메뉴가 열린 동안 조합 중 Esc는 메뉴를 닫지 않고 전파만 막아 Radix 대화상자(`SlidePanel` 등)가 받아 닫히지 않게 한다(preventDefault는 하지 않는다).
- page hide·탭 숨김·unmount 전에 pending 값을 flush하며, 저장공간 재시도도 실패하면 writer별 메모리 안전본을 유지하고 브라우저 이탈을 경고한다. 저장소가 회복되면 canonical보다 최신인 안전본만 현재 입력으로 채택하고 나머지는 durable recovery로 승격한다. 제출 cutoff용 원래 작성 시각과 recovery 보존 시작 시각을 분리하며, 같은 문서의 열린 탭에는 `BroadcastChannel`과 동일 문서 event로 제출 완료를 전달한다. 제출 완료 시 저장소 읽기·쓰기·삭제가 모두 막혀도 page-session marker로 cutoff 이전 초안을 숨기고, durable tombstone과 정리가 확인될 때까지 이탈을 경고한다. 같은 내용의 cutoff는 새 벽시계와 이미 관측한 causal 저장 시각 중 큰 값을 사용해 최초 제출 직전 시계 역행에도 낮아지지 않는다.
- 충돌·중단 복구본은 최대 30일 보존하며 최근 20개 기준으로 정리하고, UI에서 전체 저장 시각·제한된 제목/본문 미리보기·현재 화면본을 확인한 뒤 선택 복원하거나 2단계 확인으로 삭제할 수 있다. 같은 내용의 안전본은 causal 저장 시각이 가장 최신인 사본을 남기며, canonical과 같은 사본도 별도 key 사이의 교체 경합 때문에 화면에서만 숨기고 자동 물리 삭제하지 않는다. 복구본 목록 정리는 compaction에서 한 번 해석한 recovery·marker·canonical·causal raw 상태를 재사용하고, namespace가 달라지면 만료 marker를 보수적으로 유지한다. 여러 제출 표현의 cutoff 계산·삭제 후보 관측과 marker 기록도 각각 batch 처리해 같은 대형 원문과 marker namespace를 alias마다 다시 순회하지 않는다. 제출 이력은 내용 서명별 append-only tombstone을 같은 30일 동안 개수 제한 없이 유지해 연속 제출 뒤 잠든 탭의 ghost 복원을 차단한다. 복원·채택 시점에도 tombstone과 원래 저장 시각을 다시 검증하며, tombstone이 가리는 causal snapshot이 남아 있으면 기본 보존 기간을 넘겨도 먼저 제거하지 않는다. 작성 폼이 활성인 동안의 선제 정리는 브라우저 유휴 시간이 남으면 최대 4개, 시간 제한으로 실행될 때는 1개 key씩 나눠 현재 열리지 않은 문서의 current-version 불변 recovery만 정리한다. 큰 key·원문과 causal 전역 확인이 필요한 marker는 이 경로에서 보존하고, marker는 해당 source 정리에서, 큰 recovery와 marker를 포함한 전역 정리는 quota 재시도에서 수행한다. future·legacy·손상 데이터와 active source는 전역 정리에서 보수적으로 보존한다. 계정 메뉴의 기기 초안 관리에서는 현재 계정의 문서 namespace를 안전한 미리보기와 함께 모아 보고 문서별 또는 전체 폐기할 수 있다. 제출 tombstone이 가린 ghost는 목록에서 제외한다. 로그아웃 직전에는 먼저 `useLogoutSubmit`이 해당 계정의 서버 초안 폐기 대기열만 원래 operation ID·CAS 기준으로 보낸다(`flushQueuedDocumentServerDraftDiscards`). 같은 본문이 다른 version으로 남은 충돌이나 재실행 응답은 최대 3회 rebase하고, 실패·오프라인이면 건너뛴다. 전송은 server action 줄을 피하려고 `fetch`로 `POST /api/document-drafts/discard`(`document-server-draft-discard-api.ts`, Sec-Fetch-Site 또는 Origin·Host 같은 출처·JSON만 받고 검증·계정 확인·CAS는 `discardDocumentServerDraft`)에 보내며, 전체 3초 상한에서 abort한다. 그래서 그 사이 로컬 초안 정리는 최대 3초 늦어진다. 그 뒤 해당 계정의 canonical·recovery·future·legacy·marker·서버 queue와 메모리 pending을 지우고 열린 작성 흐름의 재저장을 잠근다. 저장(UPSERT) 대기열은 공유 기기 보호에 따라 보내지 않고 지운다. 다음 계정 인증 시에는 다른 계정의 잔여 namespace를 다시 정리한다.
- 포탈 section, workspace view와 관리자 학생 선택은 URL에 기록한다. 작성 화면과 저장된 문서는 검증된 내부 `returnTo`를 전달해 직전 작업 문맥으로 돌아간다.
- 첨부 업로드·서버 제출 중에는 제목·분류·첨부·editor mutation, submit, 화면 내 SPA link, 상위 상태 전환과 slide panel dismiss를 잠근다(노트의 자동 저장·제자리 생성은 예외로 입력을 잠그지 않는다). hard navigation에는 이탈 경고를 제공하고 진행 중 업로드가 unmount되면 전송을 중단한다. 브라우저 Back/Forward와 임의의 programmatic route 전환은 client만으로 완전히 취소할 수 없으므로 실제 브라우저 E2E가 별도로 필요하다.
- 새 노트·게시물·Q&A 질문·답변의 draft에는 UUIDv4 생성 작업 nonce를 저장하고 submit 직전에 전체 snapshot을 flush한다. 서버는 인증된 작성자·대상·문서 종류를 함께 영역 분리한 결정적 UUIDv8을 실제 resource ID로 사용한다. 같은 nonce와 정규화 payload의 순차·동시 재전송은 기존 결과를 반환하며, 같은 작성 흐름의 다른 payload는 초안을 유지한 채 기존 문서 열기 또는 별도 문서 분리를 선택하게 한다.
- 개인 노트와 커뮤니티 게시물은 안정 URL에서 다시 편집할 수 있다. 편집 draft와 요청은 전체 서버 기준 본문을 복제하지 않고 문서 종류·ID·저장 원문·날짜를 영역 분리한 SHA-256 지문만 보존한다. rolling 구버전 client에는 유효 서버 문서와 같을 수 없는 고정 sentinel을 함께 저장해 compact draft를 안전한 stale 상태로 연다. 저장 성공 시 compact 표현, 기준 metadata가 없는 표현, 현재 서버 기준의 구버전 표현과 사용자 필드가 같은 실제 복원 표현에 각각 cutoff tombstone을 남겨 업데이트 전 탭이 제출 전 초안을 다시 복원하지 못하게 한다. 다른 사용자 내용의 복구본은 이 alias에 포함하지 않는다. 서버는 현재 저장본의 지문을 대조하고 실제 조회한 필드를 조건으로 갱신해 다른 화면의 선행 저장을 감지한다. 노트의 날짜 입력은 생성·편집 모두 비어 있거나 실제 존재하는 canonical `YYYY-MM-DD`만 허용한다. 오래된 기준본을 복원하면 서버 최신본과 현재 초안 중 선택하게 하며, 저장 성공 응답이 유실된 동일 payload 재전송은 update 전 현재값 확인과 CAS 실패 뒤 재조회로 성공에 수렴한다.
- 노트 자동 저장(`updatePrivateNote`)과 생성(`createPrivateNote`)은 `revalidatePath`를 호출하지 않는다. action 안의 어떤 `revalidatePath`든 Next가 `x-action-revalidated`로 현재 route 전체를 다시 렌더해 입력 중 화면이 새로고침된 것처럼 보였기 때문이다(2026-10-31 확인). 대상 페이지는 세션 기반 dynamic이라 다음 navigation에서 새로 받고 열린 읽기 화면은 같은 room 읽기 연결(실시간 보기)이 맡으며, 휴지통·복원·purge·날짜 이동처럼 입력 중이 아닌 작업만 revalidate한다. 저장 응답에는 `updatedAt`을 실어 화면이 "수정" 줄을 맞춘다. 편집기(`NoteEditorForm`)는 자기 저장 응답으로 `setContent`하지 않는다. dirty 비교 기준은 제출한 편집기 HTML, 충돌·fingerprint 기준은 서버가 돌려준 sanitize HTML로 나눈다. `sanitize-html.roundtrip.test.ts`가 고정한 차이: 제목·문단·강조·목록·인용·정렬·hr·br은 round-trip이 같고, 링크 `target`·`rel`·`class`, 체크박스 `<input>`(체크 상태는 `data-checked`로 남음), 코드 블록 `language-*` class(저장본에 코드 언어가 남지 않는 알려진 한계), 표 `min-width` style, img class, YouTube iframe의 Tiptap 속성은 sanitize가 뗀다.
- 새 노트는 제자리에서 생성된다. `NoteFullForm`은 위쪽 막대·속성 줄만 바꾸는 chrome wrapper이고 `NoteEditorForm`의 create 모드가 첫 자동 저장으로 노트를 만들면 같은 편집기가 수정 모드로 이어진다(remount·`router.replace`·입력 잠금 없음). 주소만 `history.replaceState(null, …)`로 문서 주소가 되며(Next 내부 state를 그대로 넘기면 router 주소가 작성 화면에 남아 되돌아간다), 생성 대기 중 입력은 첫 update에 포함되고 `new:` 로컬·서버 초안은 제출 정리로 폐기된다. 변경 이력 등으로 이동했다가 뒤로 와서 작성 화면 트리가 노트 주소에 복원되면 폼을 그리지 않고 `router.replace`로 실제 문서 페이지를 다시 열어 두 번째 노트가 생기지 않게 한다.
- 개인 노트 mutation은 UUIDv4 operation ID와 명시적 base revision을 사용한다. D1 `batch()`와 로컬 SQLite transaction 안에서 immutable receipt, 조건부 head 변경, fail-closed sentinel, 새 full-snapshot revision을 함께 commit하거나 전부 rollback한다. 같은 operation의 exact replay는 historical result revision과 현재 head revision을 분리해 반환하며 다른 payload는 충돌로 거부한다. canonical no-op은 head와 revision을 늘리지 않고 재전송 가능한 receipt만 남긴다.
- 개인 노트 삭제는 `deleted_at` soft delete다. active 기본 조회는 휴지통 노트를 제외하고, trash/restore와 과거 revision restore는 각각 새 revision을 만든다. 30일 만료 뒤 admin purge만 head와 revision을 제거하며 tombstone과 본문 없는 ledger가 늦은 create/update의 부활을 차단한다. revision은 문서가 active/trash인 동안 append-only이고 일반 profile 삭제는 `RESTRICT`하며 전용 account-deletion transaction만 이력을 먼저 완결 삭제한 뒤 profile을 제거한다.
- 개인 노트는 Server Action 기본 1MB body의 action/form envelope 여유를 남기기 위해 sanitize된 HTML 본문 800 KiB, 제목 200자, 사용자별 head와 내용 변경 revision 100 MiB의 logical quota를 적용한다. `TRASH`·`RESTORE_TRASH` 상태 snapshot은 사용자 quota에서 제외하고 실제 D1 사용량 관측 대상으로 남긴다. version 충돌은 자동 병합하지 않고 현재 초안을 보존한 채 서버 최신본을 펼쳐 확인·복사한 다음 서버본 사용 또는 현재 초안 계속을 선택한다.
- 커뮤니티 게시물의 생성·편집·고정 변경·휴지통 이동·복원·과거 revision 복원·영구 삭제도 UUIDv4 operation ID와 명시적 base revision을 사용한다. head, 불변 receipt와 full-snapshot revision을 D1 `batch()` 또는 로컬 transaction에서 함께 처리한다. exact replay는 이후 다른 변경이 있어도 원래 결과 revision으로 수렴하며, 저장된 snapshot hash가 맞지 않으면 과거 revision 복원을 거부한다.
- 노트·게시물의 휴지통 및 이력 복원 버튼은 문서·기준 version·작업 종류(이력 복원은 대상 revision 포함)에 요청 ID를 결합한다. 결과가 불명확한 같은 작업은 같은 ID로 재시도하고, 새 기준본에서 시작한 작업은 새 ID를 사용한다. 노트 휴지통 action의 예외는 화면 내부 오류로 표시해 편집 화면과 재시도 경로를 유지한다.
- 노트·게시물의 전체 페이지 작성 및 편집은 저장 요청 예외를 폼 안에 표시하고 원문·초안·재시도 경로를 유지한다. 편집 초안에는 operation ID와 기준 revision을 보관해 화면 재진입 후 같은 요청을 재전송하며, 사용자의 내용 수정이나 충돌 기준본 선택은 새 operation을 사용한다. 버전 충돌은 권한을 재확인한 서버 최신본의 내용과 version을 함께 보여 주고 명시적 선택 전 저장을 잠근다. 늦게 도착한 화면이 이미 확인한 최신본의 version을 되돌리지 않으며, 충돌 선택 뒤 제목 입력으로 초점을 돌려준다.
- 노트·게시물 작성 및 편집 폼의 수명은 작성자와 대상 학생/문서에 결합한다. 문맥 전환 전에 시작한 저장의 늦은 성공은 새 문맥의 원문·초안 정리·진행 잠금·화면 이동에 반영하지 않는다. Q&A 질문(페이지·패널)과 답변도 저장 예외 뒤 같은 operation과 원문을 유지해 재시도할 수 있다.
- 게시물 댓글은 head와 함께 삭제하지 않는다. 휴지통 게시물은 기본 목록과 통합 기록에서 제외하고 읽기 전용으로만 열며, DB trigger가 휴지통 상태에서 새 댓글과 댓글 삭제 경쟁을 차단한다. 게시물을 복원하면 기존 댓글이 다시 함께 보이고, 관리자 purge 때만 FK cascade로 제거한다.
- 과제 제출 링크는 `src/lib/assignment-media-url.ts`가 서버에서 검증·정규화한다. YouTube는 영상 ID가 있는 watch·youtu.be·Shorts·라이브·embed 주소만 받고 `m.`·`music.` host를 `www.youtube.com`으로, SoundCloud는 트랙·세트 경로만 받고 `m.`·`www.` host를 `soundcloud.com`으로 맞춰 https로 저장한다. 앱 공유용 `on.soundcloud.com` 짧은 링크는 위젯이 재생하지 못하므로 전체 주소를 붙여 넣도록 안내한다.
- 학생은 `deleteMyAssignment`로 본인 제출을 삭제할 수 있다. 피드백 존재 확인과 삭제를 한 `DELETE … NOT EXISTS` 문으로 처리해 그 사이 등록된 피드백을 지우지 않으며, 관리자는 학생 제출을 대신 삭제하지 않는다. 과제 목록 패널과 과제 상세는 피드백이 없을 때만 취소 우선 2단계 삭제를 보인다.
- 과제 상세의 플레이어는 준비된 동안에만 현재 재생 위치 reader를 노출한다(YouTube는 HTML media `currentTime`, SoundCloud는 widget `getPosition`). 관리자 피드백 폼의 `현재 위치`는 이 값을 MM:SS로 채우고 읽을 수 없으면 직접 입력을 안내한다.
- 댓글 내용은 `src/lib/community-comment.ts`의 `COMMENT_MAX_LENGTH`(5,000 code point)를 화면과 서버(`createComment`)가 함께 쓴다. `CommentForm`은 `limitCommentContent`로 입력·붙여넣기·복원한 초안을 한도에서 자르고 `COMMENT_COUNTER_FROM`(4,500)부터 `role="status"` 줄에 글자 수를 보인다(2026-11-14).
- 댓글·과제 피드백의 로컬 작성본에는 UUIDv4 operation ID를 함께 보관한다. 응답 유실·화면 재진입 후 같은 작성본은 같은 ID로 재시도하고, 편집 또는 성공 후 새 작성은 새 ID를 사용한다. 서버는 작성자·대상별 결정적 PK와 정규화 원문을 대조해 같은 레코드의 중복 insert를 막고 다른 원문의 재사용을 거부한다. 개별 댓글·피드백을 직접 삭제해 row가 제거된 이후에는 이 재전송 보장이 유지되지 않는다.
- 새 게시물·Q&A 질문·답변의 `Cmd/Ctrl+S`는 공개 action을 호출하지 않고 최신 form snapshot을 로컬에 flush한다. 노트와 기존 문서 편집의 단축키는 명시된 서버 저장 action을 사용한다.
- Q&A의 스레드·첫 본문, 답변·상태 변경, 휴지통 이동·복원·영구 삭제는 D1 binding batch 또는 로컬 SQLite transaction으로 함께 commit하거나 rollback한다. 각 mutation은 operation receipt와 append-only `qna_thread_events`를 남기고 version CAS를 적용한다. 답변 쓰기는 ownership과 `CLOSED`·휴지통 상태를 원자 쓰기 안에서 다시 검증한다. 종료된(`CLOSED`) 질문에 학생의 답변은 거부하고, 관리자의 답변은 같은 원자 쓰기에서 상태를 `ANSWERED`로 바꾸며 등록한다(이력은 답변 한 줄, 상태 변경 줄을 따로 남기지 않는다 — 2026-11-13 사용자 결정). 상세 화면은 종료된 질문의 답변 칸을 관리자에게만 열어 두고 등록하면 다시 열린다는 안내를 붙인다. 학생에게는 지금처럼 종료 안내와 "다시 열기"만 보인다.
- 게시물·Q&A 휴지통 복원은 관리자는 모두, 그 밖의 사람은 자기가 휴지통으로 보낸 것만 할 수 있다(`RESTORE_TRASH`가 `deleted_by_id`로 검증). 휴지통 목록·상세 reader는 `withRestoreLock`(`src/lib/trash-restore.ts`)으로 같은 규칙의 `restoreLocked`만 붙이고 지운 사람 id는 내보내지 않는다. 학생 휴지통은 잠긴 글을 목록에 남기되 "Stann이 지움" 표시와 보관 기한을 보이고 복원 버튼을 빼며, 상세에서도 복원 버튼 대신 안내를 보인다(2026-11-13 사용자 결정).
- Q&A 휴지통 작업이 다른 화면의 변경과 충돌하면 오래된 snapshot의 쓰기를 잠그고 최신 상태 확인을 제공한다. 실제 서버 props의 version·삭제/권한 상태가 바뀐 후 새 작업을 허용하며, 재조회 실패의 재시도와 작성 중 답변은 유지한다. 같은 결과 불명 요청은 동일 operation으로, 새 version 또는 작업 종류는 새 operation으로 처리한다.
- Q&A 상세는 답변 제출·첨부 업로드·상태 및 휴지통 변경의 busy 상태를 함께 사용해 작업이 겹치지 않도록 한다. 계정이나 스레드가 바뀌면 해당 작성 UI의 상태 수명을 분리하고, 같은 스레드의 version 갱신에서는 작성 중 답변을 유지한다.
- Q&A 목록의 상태 필터는 `qnaStatus` URL query가 소유한다. 학생·관리자 목록과 관리자 학생별 Q&A 탭은 첫 서버 렌더에서 같은 필터를 적용하고, GET 필터 변경과 상세·새 질문·휴지통의 복귀 경로에 상위 포탈/학생 탭 문맥을 함께 보존한다.
- Q&A 검색은 `qnaQuery` URL query로 제목·질문·답변의 전체 기간을 대상으로 한다. NFKC·대소문자 정규화 뒤 띄어 쓴 단어를 대화 전체에서 AND로 찾고 HTML 속성·숨겨진 코드 없이 평문 일치 구간만 표시한다. 검색 시에만 인증된 active scope의 답변을 ID keyset으로64개씩 읽으며 관리자 학생별 검색도 동일한 student 조건을 사용한다. 상태 필터와 검색 초기화는 서로의 조건·상위 returnTo를 보존한다. 별도 검색 index나 schema 변경은 없으며 처리량은 해당 범위 대화량에 비례한다.
- Q&A 답변은 휴지통 이동·복원 동안 보존되고 관리자 purge 때만 스레드와 함께 제거된다. active 기본 조회와 통합 기록은 휴지통 질문을 제외하며, tombstone과 본문 없는 ledger가 purge 뒤 늦은 질문·답변·상태 요청의 부활을 차단한다.
- 모든 작성 form은 draft hydration이 끝날 때까지 입력을 잠근다. 종료된 Q&A도 로컬 초안이나 복구본이 남아 있으면 읽기 전용 composer를 유지하고, 업로드 오류·진행률은 alert와 progressbar 의미로 노출한다.

노트·가이드·게시물·Q&A 작성본은 문서 room과 기기 보관(IndexedDB)으로 오프라인 재연결·다중 기기 동시 편집을 제공한다(이전 로컬·서버 초안 체계는 문서 외 form에만 남는다). 세 문서 영역 모두 versioned server lifecycle, 30일 휴지통, 관리자 purge와 anti-replay ledger/tombstone을 제공한다. 게시물은 full-snapshot revision, Q&A는 질문 상태의 append-only event와 보존된 답변을 사용한다. 계정 삭제 전에 등록된 기기는 local raw token을 서버에 보내지 않고 digest 상태만 조회해 삭제된 owner의 namespace를 정리한다. 저장소 자체를 사용할 수 없는 상태에서 브라우저 프로세스를 강제로 종료하면 메모리 안전본도 유지할 수 없다. 과거 owner 정보가 없는 local storage draft는 계정 간 노출을 막기 위해 자동 이관하거나 임의 계정 정리에 포함하지 않으며 로그인 화면의 명시적 snapshot 확인으로만 지운다.

## 환경 변수와 설정

| 항목 | 용도 | 값 관리 |
|---|---|---|
| `AUTH_SECRET` | auth와 calendar feed 서명 | secret |
| `AUTH_URL` | 배포·프록시 환경의 canonical URL | 환경별 설정 |
| `DEV_ADMIN_SEED_ENABLED` | 로컬 관리자 seed 명시적 opt-in | 개발 환경 전용 |
| `DEV_ADMIN_EMAIL` | 로컬 관리자 계정 식별자 | 개발 환경 전용 |
| `DEV_ADMIN_PASSWORD` | 로컬 관리자 비밀번호 | 로컬 secret |
| `DEV_ADMIN_DISPLAY_NAME` | 로컬 관리자 표시 이름 | 개발 환경 전용 |
| `R2_ENDPOINT` | 로컬 `next dev`에서 BUCKET binding 없이 R2를 쓸 때만 쓰는 S3-compatible endpoint | 개발 환경 전용 |
| `R2_ACCESS_KEY_ID` | 위와 같은 로컬 개발용 access key | 로컬 secret |
| `R2_SECRET_ACCESS_KEY` | 위와 같은 로컬 개발용 secret key | 로컬 secret |
| `EXTERNAL_CALENDAR_ENCRYPTION_KEY` | 32-byte base64/base64url key. iCal 구독 URL, 캘린더 연결 자격 증명(Google token·iCloud 앱 암호)의 AES-256-GCM 암호화와 Google OAuth 흐름 cookie 봉인 key(HKDF 파생)에 함께 쓴다 | Worker/local secret, 운영 미설정 |
| `GOOGLE_CALENDAR_CLIENT_ID` | Google Calendar 연동 OAuth 웹 client ID(로그인용 Google provider와 별개) | Worker/local secret, 운영 미설정 |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | 위 client의 secret | Worker/local secret, 운영 미설정 |
| `R2_BUCKET_NAME` | upload bucket 이름 | 환경별 설정 |

Google 연동은 `GOOGLE_CALENDAR_CLIENT_ID`·`GOOGLE_CALENDAR_CLIENT_SECRET`·`AUTH_URL` 가운데 하나라도 없으면 꺼지고(`src/lib/calendar-sync/oauth-config.ts`), redirect URI는 `AUTH_URL`의 origin + `/api/calendar-connections/google/callback`이다. 암호화 key가 없으면 Google·iCloud 연결 모두 꺼지며 설정 화면이 "설정 필요"를 안내한다. 샘플 계약은 `.env.example`에 두고 실제 값은 commit하지 않는다. 신규 managed media는 public bucket URL을 runtime 설정으로 사용하지 않는다. 기존 URL의 trusted base는 배포 전 inventory·backfill 입력으로만 별도 관리한다.

## 테스트와 검증

```bash
npm run db:check
npm test
npm run test:integration
npm run check:tests
npm run check:fast
npm run lint
npx tsc --noEmit
npm run build
npm run build:worker
npm run build:maintenance
npm run build:scheduled
npm audit --omit=dev --audit-level=moderate
```

### 포털 테스트 운영 기준 (2026-12-18, 2027-01-18 재검토)

- 낮음은 동작·라우팅·레이아웃 안전영역·권한·상태에 무관한 순수 문구·문서·비구조 스타일 변경이다. 기존 계약과 빠른 검사로 확인한다. 일반 화면 동작·폼·조회·정렬·필터는 기존 사례 확장을 우선한다. 높음은 실시간 편집·CRDT·오프라인 보관 및 이탈 보호, 학생 데이터 소유권·권한, CAS·멱등·원자성·데이터 보존·revision, 마이그레이션, 영구 고착·빈 화면·반응형 조작 불능, 기능 스위치 조합, 공유 탭 호스트(`WorkspaceHost`·`PaneHost`) 상태 변경이다. 높음 경로의 재현된 결함은 해당 경로에서 실패를 확인한 뒤 최소 충분한 실제 계층의 회귀 사례를 보호한다.
- 멈춤선은 추가 전 이유와 기존 검증 대안을 검토하는 포털 파일럿 기준이다. PR의 테스트 추가 줄이 150줄을 초과하면 이유를 적는다(삭제를 상계하기 전 추가 줄). 파일 하나가 1,500줄 또는 실행 30초를 초과하면 기존 사례 확장을 우선하고, 새 사례가 필요하면 소유 기능별로 먼저 분리한다. 수정 회차의 신규 사례 3건까지는 기본 범위로 두고, 초과 시 이유를 기록한다. 재현된 높음 결함의 독립 실패 경로별 회귀 보호는 멈춤선의 예외다. 실제 동작 검증과 데이터 안전성을 약화시키지 않는다. 표 기반 입력 변형은 공통 준비를 쓰며 정적 선언 수와 실행 사례 수를 구분한다.
- 커밋·리뷰 수정 회차는 영향받는 테스트와 `npm run check:fast`를 기준으로 한다. 높음 경로는 해당 파일 전체와 필요한 실제 D1/공동 편집 검증까지 실행하고 가짜 통과를 점검한다. 병합 후보 HEAD에서 `npm run quality` 전체를 한 번 실행하며 HEAD가 바뀌면 최종 후보에 맞춰 확인한다. PR마다 `npm run test:delta` 결과와 정적 사례 증감·실행하지 않은 검사·실패를 한 줄로 보고한다.
- `check:fast`는 typecheck·lint·check:ui·check:tests·unit 묶음이다. `test:int:tabs`는 작업 탭·복원·이동의 분리된 DOM 파일 3개 전체와 공동 편집의 작업 탭 이름 필터를 실행하는 개발 중 빠른 확인이고, `test:int:collab`은 공동 편집 파일 전체를 실행한다. 공동 편집의 일부 사례는 이름 필터의 실행 순서에 영향을 받으므로 전체 파일을 유지한다. `npm run test:int:d1 -- src/test/<등록 파일>.integration.ts`로 영향받은 D1 파일을 선택하거나 뒤에 `--test-name-pattern=정규식`으로 범위를 좁힌다. 이름 필터는 해당 파일 전체 검증을 보완한다.
- `scripts/test-suites.mjs`의 명시 목록으로 실제 D1을 사용하는 파일은 D1, DOM·모의 환경의 파일은 DOM 그룹으로 분류한다. `npm test`는 `src` 안의 `.test.*` 실행 가능 파일을 수집하고, 새로운 `.integration.*`는 DOM 또는 D1 목록에 한 번 등록한다. `check:tests`가 목록 누락·중복·없는 파일·지원하지 않는 테스트 형식과 npm 실행 경로를 검사한다. `test:integration:dom`, `test:integration:d1`은 각 그룹 전체를 파일 단위 3동시 실행하고 기본 `test:integration`은 두 그룹을 차례로 실행한다. `test:integration:serial`은 두 그룹의 파일을 하나씩 실행하는 재현 경로다. 여러 worker에서 함께 검사할 때 `PORTAL_TEST_CONCURRENCY=1 npm run test:integration`처럼 양의 정수 상한을 줄인다. 명시 `--test-concurrency` 인수도 이 상한 안에서 적용한다. `portal-interactions.integration.tsx`의 기존 225개 실행 사례는 기능별 12개 파일(`portal-*.integration.tsx`, 각각 1,500줄 이하)로 이동하고 공통 DOM 준비는 `portal-interaction-fixture.tsx`, 작업 복원 준비는 `portal-workspace-fixture.tsx`에 둔다. 파일별 프로세스 격리와 파일 내부의 기존 실행 순서를 유지한다. D1은 파일 프로세스마다 OS 임시 디렉터리에 실제 migration을 기존 파일별 batch 경계로 적용하고 proxy를 종료한 템플릿을 만든다. 각 사례는 템플릿 상태 전체를 새 임시 디렉터리로 복제해 별도 proxy를 시작하며 환경 파일·원격 바인딩·프로젝트 `.wrangler` 상태를 사용하지 않는다. 사례의 복제본과 파일의 템플릿은 각 종료 시 정리한다.

현재 migration consistency와 `0007` upgrade, `0008→0009` account cascade, `0009→0010` 게시물·Q&A baseline, `0010→0011` media, `0011→0012` 개인정보 및 `0012→0013` 외부 캘린더 upgrade, CHECK·trigger semantic probe, 개발용 관리자 seed의 환경·입력 경계, active-profile auth guard, calendar token 회전·변조, HTML AST sanitize·YouTube payload, local draft와 서버 초안 연속성이 자동화되어 있다. 격리 D1은 노트·게시물·Q&A와 미디어 claim·봉인·purge, 학생 계정 삭제·exact replay·30일 raw-ID alias의 원자 rollback을 검증한다. 예약 정리는 bounded enqueue, poison job 격리, soft budget, 무민감 aggregate log를 검증하고 별도 설정의 maintenance·scheduled Worker를 dry-run bundle한다. DOM 격리 환경에서는 로컬 복구, terminal lock, owner별 계정 정리, ownerless snapshot 확인, 오프라인 재시도와 다중 기기 선택, 노트 제자리 생성·자동 저장 중 본문 비교체·서버본 조용한 폐기·선택 기억, 읽기 전용 노트의 폴링 갱신·숨김 정지·옛 본문 비덮어쓰기·목록 자동 갱신(`live-note.integration.tsx`)을 검증한다. Tiptap 출력과 `sanitizeHtml`의 round-trip 차이(`sanitize-html.roundtrip.test.ts`)와 `getPrivateNoteHead`의 본인·관리자 경계(`student-action-boundary.integration.ts`)도 고정한다. 실제 브라우저 E2E(Stann 입력·학생 자동 갱신 두 창 동작 포함)와 production migration·R2 설정·Cron trigger·deploy는 별도 범위다.

화면의 날짜·시각은 실행 환경 timezone(Worker SSR은 UTC)과 무관하게 `src/lib/kst-format.ts`로 Asia/Seoul 기준 표시한다. UI 계약 검사는 이 경계 밖의 locale 날짜 포맷 호출을 거부한다.

UI token, 상태 registry, 공통 component와 접근성 규칙은 [디자인 시스템](./DESIGN_SYSTEM.md)을 기준으로 한다. 되돌리기 어려운 동작은 브라우저 기본 확인창 대신 `ConfirmPanel`의 취소 우선 2단계 확인을 거치며, 확인 단계는 기존 operation ID 재사용 규칙(결과 불명 재시도는 같은 ID, 새 기준 version은 새 ID)을 바꾸지 않는다. 상태 registry는 label, semantic tone, icon key가 서로 어긋나지 않도록 단위 테스트로 보호한다.

| 품질 경계 | 현재 자동화 | 다음 보강 |
|---|---|---|
| Migration | SQL·journal·snapshot·current schema empty replay, CHECK·trigger, `0007` upgrade·inbound FK preflight, `0008→0009` cascade, `0009→0010` 게시물·Q&A, `0010→0011` media, `0011→0012` privacy, `0012→0013` 기존 데이터 보존·구독 제약·owner cascade, `0014→0015` 제출·피드백 보존, `0015→0016` 서버 초안 trigger, `0016→0017` 연결·매핑 제약·cascade, `0018→0019` 플레이리스트 제약·cascade, `0019→0020` 댓글 시점 CHECK·index와 기존 행·trigger 보존 | persistent local·remote의 실제 적용 목록에서 pending 범위를 계산하고 승인된 작업 창에서 점검 |
| 개발 credential | development/opt-in/env/input binding 단위 테스트 | 실제 local seed는 데이터 변경 작업으로 분리 |
| 인증·권한 | 미인증·role·ownership 허용/거부 단위 테스트, Q&A 격리 D1 권한 회귀, 노트 head 조회의 본인·관리자·휴지통 경계 | 다른 주요 server action의 실제 query·mutation 경계 테스트 |
| 입력·콘텐츠 | HTML5 AST tag·속성·URL allowlist, malformed·foreign-content XSS, 멱등성, upload MIME·size·quota·opaque key 정책 | 실제 R2 CORS·대용량 PUT smoke |
| 미디어 | staging/final key 분리, SEALING lease·late Copy 복구, claim/purge rollback, bounded 만료 enqueue, outbox 재시도·final prefix cursor reconciliation·private RBAC·Range 자동 테스트 | 원격 trigger·실행 상태와 실제 R2 PUT·inventory 운영 검증 |
| 문서 연속성 | local shadow·5초 checkpoint·복구·제출 경쟁, 사용자·문서별 서버 최신본·CAS·offline queue·다중 기기 명시 선택·휘발 값 제외 비교·조용한 폐기·선택 기억·제자리 생성 DOM 통합, superseded operation fence·Tiptap sanitize round-trip, 읽기 전용 노트 폴링·목록 자동 갱신 DOM 통합, 노트·게시물·Q&A revision/event·trash·purge·anti-replay 격리 D1 통합 | 실제 브라우저 reload·offline·navigation·강제 종료·대형 문서 E2E, Stann 입력·학생 자동 갱신 두 창 E2E |
| 실시간 공동 편집 | 토큰 서명·만료·key, 권한(읽기/쓰기/새 노트/draft/답글) 단위, room-core(읽기 소켓 쓰기 거부·awareness 정리·압축·상한·reset·epoch), 시드 결정성, 저장 탭 선출·VERSION_CONFLICT 재시도, 읽기 전용 실시간 보기 DOM 통합. 로컬 `wrangler dev`에서 Playwright 노트 흐름 16/16과 Ego Lite 시나리오(76982cf 기준 단위 691·통합 370). 남은 한계 L1~L10(150ef52): lifecycle 표지 조건부 저장(실제 D1)·세대 수렴·update ack·복원 준비(freeze/checkpoint)·lease renew/강등·알림 room·owner별 보관 정리·3-way 재적용 단위, 마지막 기준 lint·typecheck 0, 단위 731·통합 387, check:ui·db:check·build·build:worker 통과 | 운영 DO, 실제 hibernation 깨움(로컬 관찰 불가), 실제 네트워크 단절·online 복귀, 모바일·Safari 실기기, 며칠 이어진 room, Web Locks 없는 브라우저 |
| 계정 개인정보 | student-only 원자 삭제, old JWT 거부, cleanup digest·terminal lock, ownerless snapshot 확인, 30일 alias·second-run no-op·poison job 격리, edge-local status rate limit·rollout flag | 유효 삭제 flag, Cron/alert·오프라인 adoption 확인과 승인된 삭제 smoke |
| 과제·가이드 | 정기 회차 계산·결정적 ID·동시 생성, 형식별 제출·형식 변경 경쟁 거부, 가이드 sanitize·블록 앵커·재전송 비교, 이미지 저장 실패 시 R2 정리, 가이드 질문 권한 격리 D1 통합 | 실제 브라우저의 가이드 구간 선택·편집기 앵커 보존 E2E |
| 외부 캘린더 동기화 | Google·CalDAV client fixture(PKCE·syncToken·sync-collection·etag 충돌·XML·ICS), 실제 SQLite와 가짜 provider로 엔진(웹 우선·루프 방지·tombstone·반복 일정·종일), OAuth route 봉인 cookie, 자격 증명 AAD, 학생·관리자 경계 격리 D1 통합 | 실제 Google·iCloud 계정 연동, 운영 Cron·Google 변경 알림 |
| UI 상태 | status registry 단위 테스트, loading/error route, semantic landmark·control 정적 검토 | keyboard interaction component 테스트 |

## 변경 시 같이 볼 파일

| 변경 영역 | 함께 확인할 파일 |
|---|---|
| auth·role | `src/auth.ts`, `src/auth.config.ts`, `src/proxy.ts`, `src/lib/active-profile.ts`, `src/lib/auth-guard.ts`, `src/lib/credential-fingerprint.ts`, `src/lib/password-storage.ts`, `src/lib/actions/password.ts`, `docs/REQUIREMENTS.md` |
| schema·migration | `src/db/schema.ts`, `drizzle/**`, 관련 action, `docs/TECH_SPEC.md` |
| student portal | `src/app/(app)/dashboard/student/page.tsx`, `src/components/student-portal/**` |
| admin portal | `src/app/(app)/dashboard/admin/page.tsx`, `src/components/admin-portal/**`, `src/lib/actions/students.ts` |
| rich text·input | 관련 form, `src/lib/sanitize-html.ts`, server action |
| 문서 draft·재진입(문서 외 form·보관함) | `src/lib/form-draft.ts`, `src/lib/hooks/useFormDraft.ts`, `src/lib/legacy-draft-content.ts`, `src/lib/actions/legacyDrafts.ts`, `src/components/drafts/LegacyDraftArchive.tsx`, `src/lib/document-server-draft-*.ts`(화면에서는 미사용 이전 계약, 로그아웃 폐기와 보관함만 사용), 안정 문서 route |
| 노트 편집·실시간 보기 | `src/lib/actions/privateNotes.ts`(revalidate 범위·`getPrivateNoteHead`·reset 호출), `src/components/notes/NoteEditorForm.tsx`, `src/components/notes/NoteFullForm.tsx`, `src/components/notes/LiveNoteArticle.tsx`, `src/components/notes/useLiveCollabNote.tsx`, `src/components/student-portal/UnifiedNoteDetail.tsx`, `src/components/app-shell/RouteAutoRefresh.tsx`, `src/lib/sanitize-html.ts` |
| 실시간 공동 편집 | `worker.ts`, `wrangler.toml`, `wrangler.scheduled.toml`, `src/lib/collab/**`, `src/lib/collab/client/**`, `src/app/api/collab/token/route.ts`, `src/lib/actions/{privateNotes,guide,posts}.ts`(epoch 확인·reset), `src/components/{notes,guide,community,qna}/*`의 편집기, `docs/DEPLOYMENT.md` |
| upload·media | `src/lib/r2.ts`, `src/lib/actions/upload.ts`, `.env.example`, `docs/DEPLOYMENT.md` |
| Cloudflare binding | `wrangler.toml`, `wrangler.scheduled.toml`, `open-next.config.ts`, `docs/DEPLOYMENT.md` |
| 커뮤니티 믹스셋 링크·댓글 시점 | `src/lib/community-mixset-media.ts`, `src/lib/assignment-media-url.ts`, `src/lib/actions/posts.ts`, `src/lib/post-atomic.ts`, `src/lib/post-continuity.ts`, `src/lib/actions/comments.ts`, `src/components/community/MixsetPlayer.tsx`, `scripts/migration-check/comment-time-markers.mjs` |
| 과제 출제·정기 과제 | `src/lib/actions/assignmentTasks.ts`, `src/lib/assignment-recurrence.ts`, `src/lib/assignment-task-generation.ts`, `src/lib/actions/feedbacks.ts`, `scripts/migration-check/assignment-tasks.mjs` |
| 공용 가이드 | `src/lib/guide-content.ts`, `src/lib/guide-block-id.ts`, `src/components/editor/guide-block-id-extension.ts`, `src/lib/guide-store.ts`, `src/lib/sanitize-html.ts`(`data-block-id`), `src/lib/task-item-html.ts`, `src/lib/actions/qna.ts`, `src/lib/guide-import.ts`, `scripts/guide-import/build.ts` |
| 캘린더 동기화 | `src/lib/calendar-sync/**`, `src/lib/actions/calendarSync.ts`, `src/lib/actions/lessons.ts`, `src/lib/actions/calendarEvents.ts`, `wrangler.scheduled.toml`, `docs/DEPLOYMENT.md` |

## 문서 최신성 기준

다음 변경이 생기면 이 문서를 갱신한다.

- route, API, schema 또는 migration 변경
- 인증·권한·session 경계 변경
- 주요 모듈이나 데이터 흐름 변경
- 환경 변수, Cloudflare binding 또는 배포 방식 변경
- 검증 명령과 지원 runtime 변경

## 알려진 기술 부채

- runtime dependency audit은 현재 0건이다. 상위 의존성이 보안 패치 전 하위 의존성을 고정하는 구간은 `package.json` override로 제한하며, upstream stable이 해당 버전을 채택하면 override를 제거해야 한다.
- 개발 도구 전체 audit에는 Drizzle Kit의 구형 esbuild loader 체인에서 발생하는 moderate 권고가 남아 있다. 현재 npm 제안은 호환되지 않는 구버전 downgrade이므로 upstream 패치를 추적한다.
- migration SQL과 `drizzle/meta` 생성 이력은 `0036`까지 대응하고 `db:check`가 전체 replay와 단계별 upgrade를 검사한다. persistent local D1과 remote의 실제 적용 이력은 승인된 운영 점검 전 추정하지 않는다(마지막 기록: persistent local D1 `0009`까지).
- 대표 문서 server action과 draft 생명주기의 격리 integration test는 있으나 실제 브라우저 reload·offline·navigation·delete/restore E2E는 없다. 노트 편집기 안정화(자동 저장 revalidate 미호출·제자리 생성·서버본 조용한 폐기)와 학생 실시간 보기도 DOM 통합 테스트까지만 있고 실제 브라우저 두 창 동작은 확인되지 않았다.
- 운영 배포 직후 이미 열려 있던 탭은 build ID 불일치로 다음 Server Action에서 한 번 hard reload된다(일회성, 코드로 막지 않는다). 서버 초안 fence(b)는 같은 초·같은 version·같은 본문으로 다시 쓴 다른 기기의 행을 폐기 의도에 포함해 지운다(본문이 같아 내용 손실 없음). live view 폴링은 head 조회 1회가 D1 읽기 약 3회라 열린 읽기 탭 수에 비례해 읽기 요청이 늘며, backoff 상한 20초가 그 비용 경계다.
- 신규 managed media의 registry·문서 claim·purge 삭제 outbox와 인증 delivery, bounded 예약 정리·final prefix cursor reconciliation source를 구현했다. Copy timeout·lease·recovery grace 뒤 발견된 registry 없는 final object와 삭제 상태 object는 다음 inventory page에서 재삭제한다. production에서는 private R2 CORS·staging lifecycle·Cron과 알림을 검증해야 하며, 기존 외부 URL과 managed 형식이 아닌 legacy R2 object는 자동 삭제 대상으로 추정하지 않는다.
- 큰 문서의 전체 HTML·payload 서명은 매 입력이 아니라 지연된 flush·submit 경계에서 revision당 한 번만 만들고, 연속 입력은 최대 5초마다 최신본을 checkpoint한다. 개인 노트는 저장 HTML 800 KiB와 logical history 100 MiB 정책을 적용한다. 다만 실제 브라우저의 100 KiB·500 KiB·1 MiB frame budget과 autosave·복구 latency를 측정하지 않아 제품급 입력 부드러움은 아직 검증되지 않았다.
- rolling 호환용 제출 alias는 ghost 복원을 막기 위해 signature별 tombstone을 30일 동안 보존한다. 반복 편집 시 여러 unique entry가 origin 저장공간에 누적될 수 있으므로, 호환 종료 조건과 문서 namespace별 byte budget·용량 안내 정책은 아직 확정하지 않았다.
- 계정 삭제의 profile·원문 즉시 제거, 등록된 오프라인 기기 cleanup digest, edge-local status rate limit과 30일 raw-ID alias workflow는 구현했다. 첫 production version은 삭제 rollout flag를 닫고 cleanup·erasure scheduler와 backlog를 확인한다. 등록 전부터 오프라인인 기기는 서버가 ownerless local draft를 식별할 수 없으므로 adoption 확인 뒤 별도 version에서만 삭제를 연다.
- maintenance와 scheduled Worker artifact, log persistence·rate limit·inventory reconciliation config는 준비돼 있다. production Cron trigger와 backlog alert, immutable version 전환은 승인된 운영 작업에서 실제 검증한다.
- 운영 D1의 read-only inventory와 full export 격리 restore rehearsal은 통과했다. 실제 migration rollback anchor는 maintenance write fence 뒤 새 export/checksum과 Time Travel bookmark로 다시 확보해야 한다.
- 일부 대형 client component는 상태 hook, domain view와 presentation 경계가 한 파일에 남아 있다.
- 소셜 공유 이미지는 승인된 브랜드 asset이 준비된 뒤 metadata에 연결해야 한다.

## 응답 대기 표시와 로그아웃 잠금(2026-10-27)

- 화면 이동: `src/components/app-shell/NavigationProgress.tsx`가 다른 앱 주소로 가는 링크 클릭, `useProgressRouter()`의 `push`·`replace`, GET form 제출에서 위쪽 2px 막대를 켜고 주소가 바뀌면 끈다. 120ms 안에 끝나는 이동은 그리지 않고, 주소가 끝내 바뀌지 않으면 15초 뒤 끈다. 제출 중 이동 막기(`useBusyNavigationGuard`)가 끊은 클릭은 bubble 단계의 window까지 오지 않아 막대가 켜지지 않는다. 사이드바 메뉴는 `useLinkStatus`로 아이콘 자리에 회전 표시를 둔다.
- 버튼: `Button`의 `pending`은 비활성화·`aria-busy`·회전 표시를 함께 준다(움직임을 줄이면 멈춘 모양). 새 질문·새 글은 등록에 성공한 뒤 상세로 넘어갈 때까지 계속 잠근다. 디깅 칸 저장, 캘린더 끌어 옮기기 저장, 링크 정보 가져오기, 새 글 채널 불러오기도 진행 표시를 보인다.
- 로그아웃: `src/lib/account-logout-lock.ts`가 계정별(sha256 키) localStorage 잠금(15초 만료)을 폐기 전송 전에 기록하고 같은 탭 이벤트·다른 탭 `storage` 이벤트로 알린다. 이 잠금을 읽어 서버 초안 저장을 멈추던 hook은 2026-11-13에 지웠고 지금은 잠금을 읽는 화면 코드가 없다(공동 편집 로컬 사본은 `collab/client/local-store.ts`의 owner 잠금을 따로 쓴다). 로그아웃 action이 실패하면 자기 잠금만 풀고 오류를 보이며 다시 누를 수 있다. redirect는 실패로 보지 않는다. 폐기 API는 다른 출처 403(Origin protocol·host 비교) → 미인증 401 → 415 → 400 순서로 판정한다.

## 과제 출제·공용 가이드·캘린더 양방향 동기화(2026-10-27)

### 과제 출제와 정기 과제

- `assignment_tasks`(학생·제목·sanitize된 설명·제출 형식 `MIX`/`TEXT`/`BOTH`·마감·version)는 관리자 출제 과제다. `assignments`에 nullable `task_id`(UNIQUE, 과제 삭제 시 SET NULL)·`text_html`을 더하고 `media_url`을 nullable로 바꿨다(링크 또는 글 중 하나는 CHECK로 필수). `feedbacks.time_marker`는 nullable이 되어 재생 시점 없는 피드백이 글 제출을 포함한 과제 전체에 대한 피드백이 된다. `0015`는 이를 위해 기존 `assignments`·`feedbacks`를 행 보존 table rebuild한다.
- 관리자 action은 `requireStudentTarget`으로 대상 학생을 확인한다. 학생 제출(`submitAssignmentTask`)은 `INSERT … SELECT … WHERE`로 과제 소유와 읽은 제출 형식을 다시 확인해, 그 사이 관리자가 형식을 바꾸거나 과제를 지운 경우를 거부한다. 학생 수정은 피드백이 없을 때만 허용한다. 글은 평문 5,000자, 제목 120자, 설명 2,000자까지다. 한 번 과제를 지워도 제출은 자유 제출로 남고, 정기 회차는 따로 지울 수 없다.
- 자유 제출(`task_id` NULL, `submitAssignment`)은 `validateFreeSubmissionPayload`로 링크(선택, `normalizeAssignmentMediaUrl`)와 글(선택, escape 뒤 문단 HTML·sanitize) 중 하나 이상을 받는다. 학생 수정(`updateMyFreeSubmission`)은 본인·`task_id IS NULL`·피드백 없음을 한 UPDATE의 WHERE로 확인하고, 0행이면 피드백 여부만 구분해 안내한다(다른 학생·과제 제출은 찾을 수 없음). 생성·수정 폼(`FreeSubmissionForm`)은 계정별 초안 key `free-submission:new`·`free-submission:<id>`와 진행 중 이탈 guard를 쓴다. 목록·오늘·캘린더·상세 제목은 `describeAssignmentMedia`의 형식 중립 이름("YouTube 링크"·"SoundCloud 링크"·"링크 제출"·"글 제출")이다. 새 자유 제출은 화면이 작성본과 함께 보관하는 UUIDv4 operation ID를 받아(내용을 고치면 새 ID) `deriveCreationResourceId`로 학생별 결정적 PK를 만들고 `ON CONFLICT DO NOTHING`으로 넣는다. 같은 ID가 다시 오면 저장된 내용과 같을 때만 성공으로 답하고(다르면 거부) 알림은 처음 넣은 때에만 보낸다(2026-11-14).
- 제출 수정 폼(`FreeSubmissionForm`, 과제 화면의 `TaskSubmitForm`, `MixAnalysisWriteForm`)은 `useStaleDraftDrop`(`src/lib/hooks/useStaleDraftDrop.ts`)으로 폼을 열 때 한 번, 복원된 기기 초안의 저장 시각이 제출의 마지막 저장 시각(`updated_at`, 없으면 `submitted_at`)보다 이르면 초안을 폐기하고 저장된 제출을 보이며 `DraftStatus`의 `staleDropped` 안내를 평소 문구 자리에 낸다(다시 입력하면 거둔다). 초안 시각은 기기 시계, 저장 시각은 서버 시계라 두 시계가 어긋난 만큼은 판단이 달라질 수 있고, 시각을 모르면 초안을 지킨다. 연 뒤에 사용자가 고른 복구본은 건드리지 않는다(2026-11-14).
- `assignment_recurrences`(시작일·간격 1~12주·요일 bitmask(bit 0 = 일요일)·KST 마감 `HH:MM`·종료일 또는 최대 520회·멈춤·version)가 정기 과제 규칙이다. 주는 일요일에 시작하고, 시작일이 든 주를 0주차로 간격마다 선택 요일의 날짜가 회차다.
- 회차는 예약 실행 없이 조회할 때 만든다(`ensureRecurringAssignmentTasks`). 오늘(KST)까지와 다음 회차 하나만, 규칙당 최대 60개·호출당 120개를 만들고, 규칙이 마지막으로 바뀐 시각(`updated_at`) 전에 이미 마감된 날짜는 새로 만들지 않는다. 회차 ID는 (규칙, 날짜)의 SHA-256에서 결정되고 UNIQUE(`recurrence_id`, `occurrence_date`)와 `ON CONFLICT DO NOTHING`이 동시 요청의 중복을 막는다. 각 INSERT는 읽은 규칙 version이 그대로이고 멈추지 않았을 때만 행을 만들어, 관리자가 규칙을 바꾸는 사이 옛 규칙으로 읽은 요청이 지운 회차를 되살리지 않는다. 이미 있는 회차는 학생의 지난 회차 전체가 아니라 계획에 든 가장 이른 날짜부터만 읽고, 계획이 없으면(모두 멈춤 등) 읽지 않는다. 렌더 중에도 부르므로 `revalidatePath`를 호출하지 않는다.
- 규칙 수정·멈춤·삭제는 먼저 옛 규칙으로 밀린 회차를 만든 뒤, 마감 전이고 제출이 없는 회차만 지운다(수정·재개 뒤에는 새 규칙으로 다시 만든다). 제출된 회차와 마감이 지난 회차는 남는다(규칙 삭제 시 `recurrence_id`는 SET NULL).

### 공용 가이드

- `guide_pages`(제목 120자·정렬 순서·sanitize된 본문 800 KiB·version)는 모든 학생에게 같은 내용이다. 쓰기는 관리자만, 읽기는 관리자와 아래 "학생별 가이드 열람 권한"으로 열린 학생이다. 편집은 2026-11-01부터 노트와 같은 문서 room(공동 편집, 쓰기는 관리자만)·기기 보관·이탈 보호를 따르고 충돌 선택창은 없다(아래 "실시간 공동 편집(2026-11-01)" 절). 저장은 기준 version을 확인하는 기존 action이고 삭제도 기준 version을 확인한다. `document_server_drafts`의 `guide-page` 종류(`0016`에서 CHECK 확장)는 이전 초안 계약의 자리로 schema에 남아 있을 뿐 편집기가 쓰지 않는다.
- 저장할 때 모든 블록 요소에 `data-block-id`를 부여·보존한다(`prepareGuideHtml`). 공동 편집 중에는 편집기 extension(`guide-block-id-extension.ts`의 appendTransaction)이 로컬 변경마다 식별자가 없거나 앞 블록과 겹치는 블록에 새 식별자를 줘서 room 문서에 남긴다. 원격(Yjs sync)·첫 동기화·실행 취소 변경에는 쓰지 않는다. 식별자가 겹치면 원래 블록의 첫 글이 옮겨 간 블록이 지키고(문단 맨 앞 Enter면 아래 블록), 찾지 못하면 서버와 같게 먼저 나온 블록이 지킨다. 목록 항목·인용 같은 바깥 블록은 Tiptap이 나눌 때 새 쪽에 식별자를 복사하지 않아 자리에 남지만, 질문 위치는 고른 글을 품은 가장 안쪽 블록에 붙으므로 안쪽 문단이 글을 따라간다. 그래서 저장마다 서버가 새 식별자를 만들어 질문 위치가 끊기지 않는다. sanitize allowlist는 형식이 제한된 `data-block-id`만 허용한다. 생성 재전송은 블록 ID를 뺀 본문 전체를 비교해 같은 내용이면 기존 결과로 수렴하고, 비교는 본문 텍스트에 들어 있는 `data-block-id` 글자를 지우지 않는다.
- `guide_assets`는 학생 media 수명주기와 분리된 R2 `guide/<uuid>` key의 가이드 이미지다(JPG·PNG·GIF·WebP, 10MB). 업로드는 관리자만 한다. 전달은 관리자와 가이드가 열린 학생이 받고, "선택"인 학생은 이미지가 연결된 페이지가 열려 있거나 열린 페이지 본문에 그 이미지 주소가 있을 때만 받는다. D1 기록에 실패하면 올린 R2 객체를 즉시 지우고, 실패해 남은 객체는 예약 대사에서 업로드 후 24시간이 지난 뒤 등록 행이 없을 때만 지운다. 페이지에 연결하지 않은 등록 이미지도 보존한다.
- 가이드 구간 질문은 기존 1:1 Q&A 스레드에 `qna_guide_anchors`(스레드 PK·페이지 ID(SET NULL)·페이지 제목·블록 ID·인용문 500자)를 붙인다. 질문은 스레드 생성과 같은 원자 쓰기에서 저장되고 기존 Q&A 권한을 그대로 따른다: 학생은 본인 질문만, 관리자는 모든 질문의 위치를 가이드 화면에서 본다. 블록이나 페이지가 사라져도 인용문과 페이지 제목으로 질문을 표시한다.
- 가져오기: `npx tsx scripts/guide-import/build.ts [exportDir] [outDir]`가 Claude 문서 export(탭 7개 HTML·사진 23개·다이어그램 JSX)를 읽어 `outDir`(기본 `.wrangler/guide-import`)에 `seed.sql`, 이미지 객체, 로컬 적용 명령을 출력하는 `apply-local.sh`를 만든다. 스크립트는 local·remote D1·R2에 직접 쓰지 않는다. 내부 링크는 포탈 가이드 경로로 바꾸고 mention·byline은 지운다. seed는 `INSERT OR IGNORE`라 다시 실행해도 포탈에서 고친 내용을 덮어쓰지 않지만, 포탈에서 지운 페이지는 되살아나므로 처음 한 번만 적용한다.
- 다이어그램 JSX는 export 원본(다른 사용자가 쓸 수 있는 문서)이라 실행 코드로 신뢰하지 않는다. esbuild로 문법 변환만 한 뒤 `node --permission -` child process에 stdin으로 넘겨 렌더한다. fs 읽기·쓰기·child_process·worker·addon이 막히고 env가 비어 있어 읽거나 내보낼 비밀값이 없다(Node permission model은 네트워크를 막지 않는다). 결과 SVG는 포탈 token 색으로 정리한 뒤 이미지로 넣는다.

- 읽기 화면은 저장된 본문을 바꾸지 않고 `segmentGuideHtml`(`src/lib/guide-figures.ts`)로 나눠 그린다. 바로 이어지는 그림(설명이 "이름 · 설명"인 img + 같은 글의 문단)은 `GuideFigureViewer`의 기종 탭 하나가 되고, 번호 자리가 등록된 그림이면 같은 구역(다음 h2 전)의 첫 칸이 "번호"인 표까지 곁에 둔다. 번호 자리는 `src/lib/guide-figure-spots.ts`에 가이드 이미지 id별로 있다. 그림을 바꿔 올리면 id가 달라져 번호 버튼 없는 그림으로 보인다. 숨은 탭의 블록으로 이동하면(`#블록`) 그 탭이 열린다.
- 레슨 보기·문서 보기는 같은 `splitGuideLesson`(`src/lib/guide-lesson.ts`) 결과를 그린다. h2마다 한 단계(첫 h2 앞 글은 첫 단계), `#tool-<id>` 링크 하나만 든 문단은 도구 자리, h3가 둘 이상인 글은 접는 글이다. 모르는 도구 id는 링크 글로 남긴다. 레슨 보기에서 보지 않는 단계도 `hidden`으로 DOM에 있어 질문 위치와 `#블록` 이동이 그대로 동작하고, 도구는 보이는 단계에서만 붙는다(떠나면 소리도 멈춘다).
- 도구는 `src/components/guide/tools/<id>/`의 독립 client component이고 `tools/registry.ts`에서 필요할 때 내려받는다. 소리는 `tools/audio.ts`의 AudioContext 하나를 나눠 쓰며 한 번에 한 도구만 낸다. 재생을 준비하는 동안 멈췄거나 다시 시작한 요청은 버린다. CDJ 도구는 Stann Lumo의 곡을 쓴다. 음원은 저장소에 두지 않고 R2 `guide-tracks/<slug>.m4a`에 있으며 `/api/guide-tracks/<slug>`가 가이드가 열린 사람에게만 보낸다. 곡 목록·BPM·브레이크는 `src/lib/guide-tracks.ts`, 분석한 파형은 `public/guide-tracks/<slug>.wave`(박마다 16칸, 저·중·고음)다. 재생은 `public/guide-tracks/deck-worklet.js`가 맡아 역방향·스크래치·루프를 이어 붙인다. 화면 프레임이 실패해도 도구는 멈춘 상태로 돌아가 다시 누를 수 있다. 장비 부품(조그·페이더·노브)은 라이트·다크와 상관없이 실물 색을 쓴다.
- CDJ 실습은 `cdj/models.ts`의 CDJ-3000·CDJ-2000NXS2·XDJ-1000MK2 자리표와 `deck.ts`의 공통 재생 규칙을 쓴다. 기종을 바꿔도 곡·위치·큐·재생은 유지한다. 전체 파형은 일시정지 중 또는 VINYL 조그 윗면을 누르는 동안에만 이동한다. QUANTIZE는 한 박 단위이고 SLIP은 배경 위치를 따로 진행한다. 메모리 큐와 핫큐는 열린 도구 안에서 곡별로 보관한다. 좁은 화면은 보조 조작을 더 보기에 모은다.
- 보는 방식·해 본 과제·연습 체크는 `guide-progress:<profile id>` localStorage에만 둔다(`guide-progress.ts`).

### 학생별 가이드 열람 권한 (2026-11-13)

- `guide_access`(student_id PK → `profiles` CASCADE, mode CHECK `ALL`|`SELECTED`, updated_at)와 `guide_access_pages`(student_id → `profiles` CASCADE, guide_page_id → `guide_pages` CASCADE, 둘의 복합 PK, index `guide_access_pages_page_idx`)는 `0028_guide_access`가 만든다. 행이 없으면 닫힘, `ALL`이면 전체, `SELECTED`면 `guide_access_pages`의 페이지만 열린다. `SELECTED`인데 페이지가 없으면 닫힘과 같다. 닫힘으로 바꾸면 `guide_access` 행만 지우고 고른 페이지는 남긴다.
- `0057_guide_practice`: `guide_practice_results`(id = 화면이 만든 UUID, profile_id → `profiles` CASCADE, tool_id, level, passed, seconds, detail JSON, finished_at)와 `guide_practice_missions`(profile_id, tool_id, mission_id 복합 PK, done_at. 예전 기기에서 옮긴 체크는 0). 저장은 학생 본인만 하고 도구·단계마다 최근 30개와 최고 기록 1개만 둔다. 서버가 받는 도구·단계·과제 목록은 `src/lib/guide-practice.ts`이고 실제 도구 정의와 시험으로 맞춘다. 관리자와 학생 시선은 저장하지 않는다
- 판정은 `src/lib/guide-access.ts`의 `resolveGuideViewerAccess`·`canViewGuidePage` 하나이고 관리자는 항상 전체다. 목차(`getGuidePages`)·본문(`getGuidePage`)·질문 위치(`getGuideQuestions`)·가이드 질문 만들기(`resolveGuideAnchor`)·Q&A 스레드의 질문 위치 링크·이미지(`handleGuideAssetGet`)·사이드바 메뉴(`AppShell` → `visibleNavItems`)가 모두 이 판정을 쓴다. 열리지 않은 페이지는 없는 페이지와 같은 응답이다(404·빈 목록·같은 오류 문구).
- Q&A 스레드의 질문 위치는 페이지 제목·인용문을 그대로 주고, 보는 사람에게 열리지 않은 페이지면 `guidePageId`를 `null`로 바꾸고 `pageClosed`를 붙여 링크와 "삭제되었습니다" 안내를 뺀다.
- 본문(`getGuidePage`)은 보는 사람이 "선택"일 때만 `unwrapClosedGuidePageLinks`(`src/lib/guide-content.ts`)로 열리지 않은 페이지로 가는 `<a>`를 풀어 글자만 남긴다(2026-11-14 사용자 결정, 질문 위치와 같은 방식). 상대 주소는 본문이 그려지는 두 주소, 페이지 주소 `/dashboard/guide/<지금 페이지>`와 첫 페이지를 그리는 가이드 첫 화면 `/dashboard/guide` 기준으로 모두 읽어 어느 쪽에서든 닫힌 페이지로 가면 푼다(`closed-1`·`../guide/closed-1`·`/dashboard/guide/<id>`, 겹친 슬래시는 한 칸으로 줄여 본다). 주소창에서 붙여 넣은 포탈 origin(`AUTH_URL`)의 전체 주소도 같다(`linkedGuidePageId`). 다른 origin·scheme의 주소와 지금 페이지 안 링크(`#…`·`?…`)는 그대로다. 관리자와 "전체" 학생은 본문을 바꾸지 않는다.
- 가이드 페이지 머리줄의 "열람 학생 N명"(`GuidePageViewers`, 관리자에게만 렌더, `GuidePageScreen`이 `getGuidePageViewers`를 함께 읽는다)은 학생마다 이 페이지 열람 여부와 방식(전체·선택·닫힘)을 보인다. "선택" 학생 체크는 `setStudentGuideAccessPage`로 이 페이지만 열고 닫으며, 누른 순서대로 하나씩 보내고 실패가 섞이면 서버 값을 다시 읽는다. 다시 읽는 사이 새 체크를 보내면 실패 사유를 남겨 두었다가 그 저장이 끝날 때 다시 읽고 함께 알린다. "전체"·"닫힘" 학생은 체크 없이 학생 상세 링크만 준다(방식 변경은 학생 상세에서 한다).
- 설정은 `src/lib/actions/guideAccess.ts`가 한다. 세 action 모두 `requireStudentTarget`(관리자 확인 + 대상이 학생)을 먼저 거친다. 화면은 학생 상세 · 개요의 `GuideAccessControl`이며 고른 방식과 페이지는 화면에만 두었다가 `저장`에서 `saveStudentGuideAccess`(방식 + 열 페이지 + 닫을 페이지)로 한 번에 보낸다. 서버는 한 원자 쓰기로 모두 반영하거나 모두 거절하고, 실패하면 고른 내용이 화면에 남는다.
- 사이드바 메뉴는 layout이 그려질 때(첫 진입·새로고침) 정해진다. 설정을 바꿔도 이미 열려 있는 학생 화면의 메뉴는 다음 새로고침에 바뀌고, 열람 자체는 요청마다 다시 판정한다. 이미지 응답은 `private` cache라 닫기 전에 본 이미지는 그 브라우저에 남을 수 있다.
- 가이드 페이지 삭제(`deleteGuidePageRecord`)와 학생 계정 삭제(`account-privacy-atomic`)는 열람 행도 함께 지운다.
- `0028`의 backfill은 적용 시점의 `role = 'student'`이고 가입을 마친 계정(`password_hash`가 있고 `invite:`로 시작하지 않음)에 `ALL` 행을 넣는다. 가입 링크만 받은 계정과 관리자는 행이 없다. `npm run db:check`가 `0027 → 0028` upgrade(표·제약·cascade·backfill 대상)를 검사한다.

### 그룹레슨 (2026-11-16)

- 표: `lesson_groups`(id, name 1–60자 CHECK)와 `lesson_group_members`(student_id PK → `profiles` CASCADE로 학생당 그룹 하나, group_id → `lesson_groups` CASCADE). 레슨·과제·커리큘럼·일정은 학생별 행 그대로이고 그룹은 묶음일 뿐이다. 규칙은 `src/lib/lesson-groups.ts`·`src/lib/lesson-group-rules.ts`, action은 `src/lib/actions/lessonGroups.ts`(만들기·고치기·해제는 관리자, 학생은 본인 그룹 이름과 멤버 표시 이름만). 그룹 노트가 남아 있으면(휴지통 포함) 해제하지 않는다.
- 일정: `src/lib/group-lesson-items.ts`의 `mergeGroupLessonItems`가 같은 그룹 + 같은 시작 시각 + 같은 출처의 레슨이 멤버 모두에게 있을 때만 관리자 "전체 학생" 일정에서 한 항목("그룹레슨 · 이름")으로 합친다. 관리자가 옮기거나 지우면(`src/lib/actions/lessons.ts`) 멤버 레슨을 조건부 원자 batch로 함께 바꾸고, 학생이 옮기면 본인 레슨만 바뀐다. `createGroupLesson`은 관리자 전용이다. 학생 화면은 `tagStudentGroupLessons`로 본인 레슨에 그룹 표시만 붙이고 다른 학생의 레슨은 주지 않는다.
- 과제·커리큘럼: 과제는 기존 "다른 학생에게도 내기"(학생별 operationId) 위의 "받는 학생" 선택, 커리큘럼 모듈은 `createModule`의 같은 그룹 멤버 fan-out(INSERT…SELECT + sentinel). 낸 뒤에는 학생별로 고치고 지운다.
- 노트 접근(2026-11-23 사용자 결정): `src/lib/note-access-rules.ts`가 두 판단을 둔다. `resolveNoteAccess`(읽기·쓰기 — 편집·자동 저장·날짜 이동·이미지 연결·이력 되돌리기·가이드 인용·공동 편집 쓰기 토큰)는 관리자, 개인 노트는 그 학생 본인(`student_id`, 작성자가 Stann이어도), 그룹 노트는 지금 멤버다. `canManageNoteLifecycle`(휴지통 이동·휴지통 복원)은 관리자, 개인 노트는 작성자 본인(`author_id`), 그룹 노트는 지금 멤버다. 영구 삭제는 관리자만이다. 원자 쓰기는 `noteWriteAccessSql(actor, "edit" | "lifecycle")`로 같은 batch 안에서 개인 노트는 `student_id`/`author_id`를 다시 확인하고, 미리 읽는 판단은 `canMutateNote`/`canManageNoteLifecycle`(`readNoteAccess`/`readNoteLifecycleAccess`)이다. 노트 상세 응답의 `canManageLifecycle`이 문서 화면의 더 보기(휴지통 이동)와 휴지통 상태의 복원 버튼을 정하고, 휴지통 목록의 `canWrite`도 같은 규칙이다. 본문 이미지 연결(`DOCUMENT_EDITOR_UPLOADER_CONDITIONS`)은 개인 노트의 작성자·그 학생·관리자가 올린 이미지를 받는다. 수업 도구(타이머)·강사 메모는 쓰기 권한이 아니라 관리자 역할로 정한다(`requireAdmin`, 페이지는 관리자일 때만 `instructor`를 넘긴다).
- 그룹 노트: `private_notes.group_id`(→ `lesson_groups` RESTRICT). 판정은 `src/lib/note-access-rules.ts`의 `resolveNoteAccess` 하나이고 그룹 노트는 관리자 또는 지금 멤버가 읽고 쓴다(student_id·author_id로 정하지 않음). 원자 쓰기는 `noteWriteAccessSql`로 같은 batch 안에서 멤버십을 다시 확인한다. 만든 사람이 student_id·author_id이고 관리자가 만들면 관리자다. 개인 노트 목록·일정·레슨 노트·강사 메모는 `group_id IS NULL`만 본다. 영구 삭제는 관리자만이며 tombstone의 `group_id`(`0030`)로 지금 멤버에게만 PURGED를 준다. 만들기 request hash는 groupId가 있을 때만 그 값을 더해 개인 노트 hash는 바뀌지 않는다.
- 계정 삭제: 멤버십을 지우고, 그 학생이 만든 노트(그룹 노트 포함)는 기존 규칙대로 지운다. 다른 사람이 만든 그룹 노트에 그 학생이 올린 ATTACHED 이미지는 지우지 않고 owner를 그 노트의 student_id에게 넘긴다(`0030` trigger가 ERASING 삭제 작업 중의 이 전이만 연다).
- 그룹레슨 줄의 노트(2026-11-20, 캔버스 UxReview1120Admin ②·Policies ⑪): 업무함의 합친 그룹 줄과 학생 상세 레슨 일정의 그룹레슨 줄은 `buildGroupLessonNoteLink`로 그 날(KST) 그 그룹의 그룹 노트를 열고, 없으면 `notes/new?space=group`(저장 위치 그룹)로 새로 쓴다. 그룹 노트 id는 `queryGroupLessonNoteIds(db, { range?, groupId? })`가 읽는다(업무함은 기간, 학생 상세는 `getLessonNoteIdsForStudent`가 그 학생의 지금 그룹으로 좁힘). 개인 노트는 그룹 줄의 기준이 아니다.
- 그룹 노트 수업 도구는 서버가 확인한 활성 멤버 이름과 이전 공통 메모를 관리자에게만 보낸다. 선택한 멤버의 날짜별 또는 학생 전체 행을 열 때 본문을 읽는다. 노트에서 쓰면 현재 그룹과 멤버십을 action에서 다시 확인한다.
- 검증: `src/test/group-notes.integration.ts`, `src/test/lesson-groups.integration.ts`, `src/lib/group-lesson-items.test.ts`, `db:check`의 `0028 → 0029`·`0029 → 0030` upgrade 검사.

### 가이드 글을 노트에 담기 (2026-11-16)

- 인용 HTML은 `src/lib/guide-note-quote.ts`의 `buildGuideNoteQuoteHtml` 하나가 만든다: `<blockquote>` 안에 문단(`<p>`)·제목(`<strong>`)·목록(`• `)·표 행(칸 글을 ` · `로 이음)과 마지막 줄 `<a href="/dashboard/guide/<id>#<block>">가이드 · 제목</a>`, 아래 빈 `<p>`. 글은 escape하고 블록 식별자가 형식에 맞지 않으면 `#`을 뺀다. 결과는 sanitize를 거쳐도 그대로다(노트 저장 경계). 링크 모양은 `globals.css`의 blockquote 마지막 줄 단독 가이드 링크 규칙이 정한다.
- 화면의 구간 읽기는 `src/lib/guide-note-quote-selection.ts`의 `collectGuideQuoteSelection`(p·h1–6·pre·tr 줄 단위, 첫·끝 줄은 고른 곳까지, 이미지는 개수만)이다.
- 가이드 화면에서 노트로 넘길 때는 HTML을 sessionStorage(`portal:guide-note-quote:<token>`, 30분)에 두고 노트 주소에 `guideQuote=<token>`만 붙인다(`src/lib/guide-note-quote-handoff.ts`). 노트 편집 화면은 token을 한 번 꺼내 지우고 주소에서 뺀 뒤, 편집 가능할 때만 문서 끝에 넣는다(새로고침·뒤로 가기에 두 번 들어가지 않음). 넣은 뒤 저장은 기존 CRDT·자동 저장 경로 그대로다.
- 서버 action은 `src/lib/actions/guideNoteQuote.ts`: `getGuideQuoteDestinations`(학생은 요청 공간을 무시하고 본인 공간, 관리자는 학생·그룹 목록과 볼 수 없는 학생 이름), `openGuidePageForQuote`(관리자 전용, `planGuideQuoteOpen` 결과대로 페이지 행을 먼저 쓰고 SELECTED로 바꾼다. 다시 보내도 결과가 같다), `getGuideQuotePickerPages`·`getGuideQuotePickerPage`(노트 대상은 `readNoteAccess`로 쓰기 권한·휴지통을 확인하고, 노트의 학생 또는 그룹 멤버 모두와 보는 사람에게 열린 페이지만).
- 편집기: `editor-block-commands.ts`의 `guide-quote` 명령은 `openGuideQuote`가 있을 때만 보이고, `FullEditor`가 `GuideQuotePicker`를 열어 저장해 둔 커서 자리에 `insertContentAt`으로 넣는다.
- 검증: `src/lib/guide-note-quote.test.ts`, `src/test/guide-note-quote.integration.ts`.

### 캘린더 양방향 동기화

- 연결 구조: 관리자가 Google 계정(OAuth)과 Apple ID(앱 전용 암호, CalDAV)를 각각 한 번 연결한다(`calendar_connections`, (owner, provider) UNIQUE). 학생마다 연결별로 원격 캘린더 하나를 매핑한다(`calendar_mappings`, (connection, student)·(connection, remote calendar) UNIQUE). 학생마다 provider가 달라도 되고 한 학생에 Google·iCloud를 둘 다 매핑할 수도 있다. 학생은 외부 계정 없이 공유받은 캘린더를 기존 앱에서 본다. 학생 계정 삭제 transaction은 그 학생의 매핑을 지우고 link·반복 일정 사본은 cascade로 함께 지운다.
- 포탈이 중심(hub)이다. 레슨·일정 action은 commit 뒤 `schedulePushStudentCalendarChanges`로 응답을 보낸 다음(Next `after`, OpenNext에서는 Workers `waitUntil`) 그 학생 매핑에 push한다(전체 4초 예산). 원격 실패는 포탈 저장을 실패시키지 않고 `last_error`에 남으며, 놓친 변경은 다음 동기화가 fingerprint 차이로 보낸다. 캘린더 조회(`syncAndGetExternalItems`)는 표시 전에 매핑별 증분 pull을 실행한다(20초 예산, 매핑별 60초 throttle). 원격 실패는 화면 표시를 막지 않는다.
- 루프 방지: `calendar_sync_links`(매핑·로컬 종류 `LESSON`/`EVENT`·로컬 ID·원격 ID·etag·로컬 fingerprint)와 원격 일정에 숨겨 붙이는 portalRef. 로컬 → 원격은 link(원격 ID NULL)를 먼저 claim하고 원격을 만든 뒤 ID·etag를 기록한다. 원격 생성은 portalRef에서 만든 결정적 ID(Google event id, iCloud 리소스 이름)로 하므로 응답이 유실되거나 lease가 만료된 두 실행이 겹쳐도 사본이 하나다(Google 409·iCloud 412는 기존 리소스를 읽어 덮는다). 남은 NULL link는 다음 동기화가 `findByPortalRef`로 복구한다. 원격에서 온 일정이 link나 portalRef를 가지면 새로 만들지 않는다. portalRef가 있는데 link가 없으면 같은 학생의 로컬 행이 있을 때만 link를 복구한다(`RELINKED`, 다음 push가 로컬 내용으로 원격을 맞춘다).
- 충돌은 웹 우선이다. 원격 쓰기는 If-Match(etag)로 하고, 412이면 link의 원격 ID로 최신 리소스를 다시 읽는다(`get`, 가져온 일정에도 동작). 마지막 동기화 뒤 로컬이 바뀌었으면 일정의 현재 원격 값을 로컬 규칙으로 정규화해 달라진 필드만 다시 쓰고(웹에서 지운 단일 일정은 반복 전환을 확인하고 최신 etag로 다시 지운다), 그대로면 원격 내용을 받아들인다. 원격 값을 로컬 행에 반영·삭제할 때는 읽은 값이 그대로일 때만 쓰는 조건부 문장이라, 그 사이 웹 수정이 있으면 되돌리고 웹 우선으로 다시 판단한다. 전체 재동기화에서 원격 목록에 없는 연결 항목은 `get`으로 확인해 window 밖으로 옮겨졌으면 옮긴 날짜를 반영하고, 없을 때만 삭제한다(실행당 20건, 넘으면 cursor를 저장하지 않고 다음 실행이 이어서 확인). 실행은 원격 쓰기마다 lease를 연장하고 소유를 잃으면 멈춘다. Google token 갱신 결과는 읽었던 암호문이 그대로일 때만 저장(CAS)해 회전된 refresh token을 덮지 않는다. Google 연결 완료는 server action이 아닌 일반 모듈(`google-connection.ts`)이라 봉인된 state를 검증한 callback만 부른다. 실행 끝의 오류·`NEEDS_REAUTH` 기록도 lease를 아직 가졌고 사용한 자격 증명 암호문이 그대로일 때만 저장한다. 조회·예약 동기화는 lease를 풀기 전에 마지막 cursor로 꼬리 pull을 한 번 더 해 실행 중 생긴 원격 변경을 담고, 알림 동기화는 lease가 잡혀 있으면 20초 안에서 1초 간격으로 풀리기를 기다린다. token 회전 저장은 CAS를 10회까지 다시 시도하고, 그래도 못 하면 회전을 잃은 채 성공하지 않고 오류로 끝낸다(다음 실행이 다시 시도).
- 삭제: 레슨·일정은 hard delete이므로 같은 원자 쓰기에서 link fingerprint를 `DELETED` tombstone으로 바꾸고(`markLinksDeletedStatement`), 원격 remove 성공 뒤 link를 지운다. 원격 삭제는 link가 있는 로컬 행을 지우되, 로컬이 마지막 동기화 뒤 바뀌었으면 원격에 다시 만든다. 전체 재동기화(Google 410, CalDAV token 만료)에서 window 안 로컬 항목의 원격 사본이 보이지 않으면 지우기 전에 portalRef로 먼저 찾아 window 밖으로 옮겨진 사본은 다시 잇는다(실행당 20건, 나머지는 지우지 않고 다음으로 미룬다).
- 원격에서 새로 생긴 일정(portalRef 없음)은 그 학생의 `calendar_events`(NOTE)로 가져온다. portalRef가 있어도 그 포탈 일정 원본(`calendar_events`·`calendar_group_events`)이 누구 것으로도 없으면 원격에만 남은 일정으로 보고 같은 방식으로 가져온다(2026-11-17, 매핑 해제 때 지운 일정을 다시 매핑하면 되살린다). 레슨 portalRef와 다른 학생·그룹에 남아 있는 일정은 가져오지 않는다. 원격 반복 일정은 로컬 행을 만들지 않고 `calendar_remote_series`에 ICS 사본(256 KiB 이하)으로 두어 읽기 전용 외부 항목으로 펼친다. Google은 `singleEvents=false`로 master·예외 instance를 받는다.
- 반복 일정 펼치기 한도(2026-11-13 사용자 결정): `EXTERNAL_CALENDAR_MAX_OCCURRENCES`(2,000)는 보이는 기간 안에 들어온 일정만 세고, 기간 이전 회차를 건너뛰는 반복 계산은 `EXTERNAL_CALENDAR_MAX_SCANNED_OCCURRENCES`(50,000)로 따로 막는다(예외가 없는 반복의 지난 회차는 세부 계산 없이 건너뛴다). 매핑을 풀 때(`removeCalendarMapping`)는 쓰기 hook과 같은 시간 예산으로 push 동기화를 한 번 먼저 돌려, 포탈에서 고친 뒤 밀린 변경이 바깥 캘린더에 남도록 한다(best-effort — 실패해도 매핑은 풀리며, 연결 자체를 끊는 경로는 해당하지 않는다). 그 뒤 `src/lib/calendar-sync/mapping-cleanup.ts`의 문장으로 그 매핑에 원격 ID가 확인된 포탈 일정 삭제와 매핑 삭제를 한 batch로 commit한다(2026-11-17 사용자 결정): 학생 매핑은 그 학생의 `calendar_events` 중 `group_event_id`가 없는 일정, 그룹 매핑은 `calendar_group_events` 원본과 멤버 사본. 대상은 batch 안의 subquery로 고르고 다른 매핑에도 link가 있는 일정은 남긴다(남은 캘린더의 원격 사본을 지우거나 다시 가져오지 않게). 레슨·원격 일정은 건드리지 않고, 연결 해제(`disconnectCalendarConnection`)는 포탈 일정을 남긴다.
- 종일: `calendar_events`에 종일 열이 없으므로 원격 종일 일정은 KST 00:00 ~ 배타적 끝으로 저장하고, 시작·끝이 모두 KST 자정이고 길이가 24시간의 배수면 종일로 보낸다. 레슨은 원격 제목 "레슨", 60분이며 원격에서 옮긴 경우 `scheduledAt`만 반영한다. 끝 시각 없는 포탈 일정은 60분으로 보낸다.
- 범위·빈도: window는 지금 -90일 ~ +365일, 실행당 원격 쓰기 60건. 증분 동기화는 UTC 날짜가 바뀌면 새로 들어온 미래 구간도 별도로 읽는다. 모든 동기화는 조건부 UPDATE lease(`sync_lease_until`, 60초)로 같은 매핑을 동시에 돌리지 않는다. 쓰기 뒤 push는 throttle을 건너뛰지만 lease는 지킨다.
- provider client는 SDK 없이 fetch만 쓴다. Google은 `calendar.events`·`calendar.calendarlist.readonly` scope, `syncToken` 증분(410이면 전체 재동기화), iCloud는 `sync-collection`·`calendar-multiget`(50개씩)과 etag를 쓴다. 허용 host(Google API·OAuth host, `caldav.icloud.com`·`p<N>-caldav.icloud.com`), HTTPS, credential·port 없는 URL만 요청하고 Google redirect는 거부, CalDAV redirect는 같은 허용 host 안에서 3회까지 따른다.
- 보안: 연결·매핑·지금 동기화는 `requireAdmin`(매핑 대상은 `requireStudentTarget`), 학생은 자기 상태와 외부 항목만 본다. Google refresh·access token과 iCloud 앱 암호는 `EXTERNAL_CALENDAR_ENCRYPTION_KEY`로 AES-GCM 암호화하고 AAD `calendar-connection:v1:<연결 ID>:<provider>`로 다른 행·provider로 옮긴 ciphertext를 거부한다(`credentials.ts`). 원문은 응답·화면·로그에 돌려주지 않고 `last_error`에는 짧은 한국어 분류만 남긴다. 인증 실패는 연결을 `NEEDS_REAUTH`로 바꾸고 내부 일정은 그대로 둔다.
- Google OAuth는 PKCE(S256)·`access_type=offline`·`prompt=consent`다. state·code verifier·시작한 관리자·만료(10분)를 서버 저장소 없이 HttpOnly cookie(`portal_google_calendar_oauth`, path `/api/calendar-connections/google`)에 담고, 암호화 key에서 HKDF로 파생한 별도 AES-GCM key로 봉인한다. callback은 봉인 해제·state 상수 시간 비교·같은 관리자·만료를 확인한 뒤 code를 교환하고, code·token·verifier를 log·응답·주소에 남기지 않는다. `calendar.events` scope가 빠지면 연결하지 않는다.

### 그룹 캘린더 (2026-11-16)

- 표(`0031`): `calendar_mappings`는 대상이 학생(`student_id`) 또는 그룹(`group_id` → `lesson_groups` CASCADE) 하나다(`calendar_mappings_target_check`, (connection, group) UNIQUE, (connection, remote calendar) UNIQUE 유지). 표를 다시 만들 때 자식 표(`calendar_sync_links`·`calendar_remote_series`·`calendar_push_channels`)는 DROP cascade를 피하려 백업·복원한다. `calendar_group_events`(그룹 일정 원본, 그룹 CASCADE)와 `calendar_events.group_event_id`(→ 원본 SET NULL, 그룹이 사라지면 사본은 개인 일정으로 남음).
- 대상(`src/lib/calendar-sync/sync-target.ts`): 그룹레슨은 멤버(2명 이상) 모두에게 같은 시작 시각의 레슨이 있는 시각이다. 그룹 캘린더의 그룹레슨 일정은 학생 id 순 첫 멤버의 레슨 id를 link `local_id`·portalRef로 쓴다. 학생 매핑은 같은 연결 계정에 그 학생 그룹의 그룹 캘린더가 있을 때만 그룹레슨과 `group_event_id` 사본을 push 대상에서 뺀다. 그룹 캘린더가 없는 계정(예: 그룹 캘린더는 Google에만 있고 학생 캘린더는 iCloud)의 개인 캘린더에는 그대로 올린다.
- 엔진(`engine.ts`): 그룹 매핑의 원격 이동은 멤버별 조건부 UPDATE + sentinel로 멤버 레슨을 함께 옮기고, 원격 일정 import는 원본 + 멤버 사본을 함께 만든다. 원본 수정·삭제는 사본에 먼저, 원본은 조건부로 쓴다. 그룹 매핑 실행이 로컬을 바꾸면 그룹의 다른 활성 그룹 매핑과 멤버 개인 매핑을 push한다(`mapping-sync.ts`).
- push 범위: 레슨·일정 쓰기 뒤 push는 본인 학생·그룹 매핑, 그다음 그룹에 그룹 캘린더가 있으면 다른 멤버의 개인 매핑까지 돈다(본인과 멤버에 4초 예산을 따로 쓰고, 넘으면 다음 동기화). 그룹 매핑 저장·해제와 그룹 멤버 변경·해제(`lessonGroups.ts`)는 관련 학생을 응답 뒤 push한다. 그룹 해제는 cascade 전에 그 그룹 매핑의 Google channel을 멈추고, 그룹 노트가 남아 해제가 거부되면 channel을 다시 등록한다.
- 조회: 학생 동기화 상태·Google channel 갱신·원격 반복 일정·홈 다음 레슨은 본인 그룹의 그룹 매핑을 포함한다. 홈 다음 레슨은 같은 그룹 일정이 두 provider에 있어도 사본 하나로 센다.
- 멤버 사본 떼어 내기(2026-11-20 사용자 결정): 학생이 그룹 일정의 멤버 사본(`calendar_events.group_event_id`)을 실제로 고치면(`calendarEvents.ts`, 바뀐 칸이 있을 때만) 같은 UPDATE에서 `group_event_id`를 비워 개인 일정으로 둔다. 이후 원본을 고치거나 지워도 따라가지 않는다(멤버가 그룹에서 빠질 때와 같은 규칙). 검증: `calendar-sync.integration.ts`.
- 관리자의 사본 옮기기 확인(2026-11-21 사용자 결정): 관리자가 학생 일정에서 끌어 옮기거나 길이를 바꾸는 것(`moveCalendarEvent`)도 같은 떼어 내기를 거친다. 통합 항목은 사본이면 원본 id 대신 `metadata.groupCopy`만 싣고(`createCalendarEventUnifiedItem`), `UnifiedCalendar`는 `needsGroupCopyMoveConfirm`(관리자·포탈 일정·사본)이면 저장 전에 `GroupCopyMoveDialog`로 묻는다. 묻는 동안 칩은 놓은 자리에 보이고(확인 대기 이동을 표시 항목에 겹친다), 취소·Esc·바깥 누르기는 겹침을 지워 칩을 제자리로 돌리며, 확인하면 옮긴 뒤 알림에 떼어졌다고 덧붙인다. 옮긴 화면 항목은 `applyCalendarMoveToItem`이 사본 표시를 빼 되돌리기(시간만 되돌린다)와 다음 이동이 다시 묻지 않는다. 학생 본인의 이동은 묻지 않는다. 관리자는 상세 패널에서 학생 일정을 고치지 않으므로(삭제만) 끌어 옮기기에만 묻는다.
- 관리자 화면: `getCalendarSyncOverview`가 매핑마다 `targetKind`·`targetName`·`memberNames`와 고를 수 있는 그룹(멤버 2명 이상)을 준다. form 값은 `target=student:<id>|group:<id>`(예전 `studentId`도 받음).
- 삭제: 그룹레슨 기준 레슨이 지워지면(관리자 삭제·계정 삭제) 그룹 매핑 link는 tombstone 없이 남지만, push가 로컬 행이 없는 link를 고아로 보고 원격 사본을 지우며 portalRef가 있는 원격 일정은 다시 가져오지 않는다.
- 계정 삭제는 학생 매핑만 지우고 그룹 매핑은 남는다(멤버십이 지워지며 그 학생 레슨은 그룹레슨에서 빠진다).
- 멤버 변경(`saveLessonGroup`): 빠진 멤버의 그룹 일정 사본은 원본 연결만 끊어 개인 일정으로 남기고, 새 멤버에게는 아직 시작하지 않은 그룹 일정 사본을 같은 batch에서 만든다(원래 멤버가 지운 사본은 다시 만들지 않는다). 그룹레슨 기준 멤버(학생 id 순 첫 멤버)가 바뀌면 push가 예전 link를 고아로 지우고 새 기준 레슨으로 다시 올린다.
- 검증: `src/lib/calendar-sync/group-calendar.test.ts`(엔진 10), `src/test/calendar-sync.integration.ts`의 그룹 캘린더 action 흐름 둘(저장·이동·해제, 삭제·계정 삭제·그룹 해제 channel), `src/test/lesson-groups.integration.ts`의 멤버 변경 사본, `db:check`의 `0030 → 0031` upgrade 검사.

### 캘린더 실시간 반영(2026-10-27 사용자 결정)

`0018`·알림 route(channel id·token·resource id 검증, 실패는 빈 404)·채널 등록·갱신·중지와 `worker.ts` `scheduled`의 캘린더 동기화(유지보수와 `Promise.allSettled`로 분리, 50초 상한, Worker env는 `runWithCalendarSyncEnv`로 전달)는 코드와 fixture·격리 D1 테스트로 구현했다. 운영 Cron 활성화·Google 알림 주소 운영 등록·deploy는 별도 승인 범위이고, Cron이 켜지기 전에는 캘린더 조회 때만 채널이 갱신되어 7일 동안 조회가 없으면 알림이 끊긴다.

- 외부 캘린더를 하나만 연결한 학생: 포탈 → 외부는 위의 저장 직후 push(구현 완료). Google → 포탈은 Google 변경 알림(`events.watch`, type `web_hook`)으로 포탈을 열지 않아도 반영한다. iCloud는 알림 기능이 없어 포탈 조회와 예약 동기화 때 반영한다.
- 둘 다 연결한 학생: 포탈이 중심이 되어 Worker 예약 실행의 캘린더 동기화가 Google ↔ iCloud 변경을 전달한다. 학생별 연결 수 제한은 두지 않는다.
- `0019_digging_playlists`: 학생(profiles cascade)·provider(`beatport`/`soundcloud`)·정규화 url·nullable 제목(200자)·메모(2,000자)·생성/수정 시각. CHECK가 provider와 url 앞부분 일치·길이를 막고 UNIQUE(`user_id`, `url`)가 중복과 학생별 조회를 맡는다. 계정 삭제 문장 목록에도 포함한다. `db:check`가 채워진 0018 DB에서 0019 upgrade·제약·cascade를 검사한다.
- `0018_calendar_push_channels`: 매핑 PK(매핑 삭제 시 cascade)·channel ID(UNIQUE)·resource ID·token SHA-256 hex(원문은 Google에만 보낸다)·만료 시각. 채널 수명은 7일로 요청한다.
- 채널 관리: 알림 주소는 Google OAuth redirect URI의 origin + `/api/calendar-connections/google/notify`이고 https일 때만 등록한다(로컬 http는 건너뜀). 채널이 없거나 24시간 안에 만료되면 새 채널을 등록하고 이전 채널은 best-effort로 중지한다. 매핑 저장 뒤 등록, 매핑 해제·연결 해제 전에 중지한다.
- 알림 route는 로그인 없이 `X-Goog-Channel-ID`·`X-Goog-Channel-Token`을 저장된 digest와 상수 시간 비교한다. 실패는 정보 없는 404, `sync` 상태는 200, 그 밖에는 200 응답 뒤 해당 매핑만 lease를 지키며 강제 pull한다. 본문·헤더는 로그에 남기지 않는다.
- 예약 동기화: `worker.ts` `scheduled`가 기존 예약 정리와 독립적으로 모든 활성 매핑을 동기화하고(60초 throttle·lease 동일, 매핑 하나의 실패는 나머지를 막지 않음, 시간 상한 안에서만 새 매핑 시작) Google 채널을 갱신한다. request context가 없으므로 event env를 calendar 설정·암호화 key 읽기에 넘긴다. `wrangler.toml`·`wrangler.scheduled.toml`의 `[triggers]`는 바꾸지 않는다.

## 커뮤니티 믹스셋 링크와 재생 시점 댓글(2026-10-29)

- 매체 저장과 판별: 링크 게시물은 별도 column 없이 정규화된 주소를 `posts.media_url`에 두고 `media_object_id`를 비운다. `classifyMixsetMedia`(`src/lib/community-mixset-media.ts`)는 `media_object_id`가 없고 https이며 host가 `www.youtube.com`·`youtu.be`·`soundcloud.com`인 주소만 링크로, 나머지 `media_url`(업로드 오디오·legacy 주소)은 오디오로 본다. 판별을 host로만 해 정규화 규칙이 나중에 바뀌어도 저장된 링크를 오디오로 잘못 읽지 않는다.
- 링크 입력: `normalizeMixsetLinkUrl`은 과제 제출의 `normalizeAssignmentMediaUrl`을 그대로 써서(YouTube 영상·Shorts·라이브·embed, SoundCloud 트랙·세트, `on.soundcloud.com` 거부) 안내 문구만 게시물 기준으로 바꾼다. form 칸은 legacy `mediaUrl`과 섞이지 않게 `mixsetLinkUrl`이다. `createPost`는 FEEDBACK이 아닌 게시판의 오디오·링크와 오디오·링크 동시 전송을 거부한다. 새 글 form(`NewPostForm`)은 파일·링크 값을 둘 다 초안에 보관하고 고른 방식(`mixsetMediaMode`)의 값만 보내며, 링크로 게시에 성공하면 보관하던 업로드 파일을 `abandonMediaUpload`로 정리한다.
- 링크 수정: `updatePostContent`는 form에 링크 칸이 있을 때만 링크를 바꾸고, FEEDBACK·`media_object_id` NULL·저장값이 링크인 게시물이 아니면 거부한다(비우기·오디오↔링크 전환 없음). `updatePostAtomically`가 같은 조건을 원자 쓰기 안에서 다시 확인하고 `media_url`을 함께 UPDATE하며, no-op 판정에도 `media_url`을 넣는다. full-snapshot revision에 `media_url`이 들어 있어 이력 복원 시 링크도 돌아온다.
- request hash: `POST_REQUEST_HASH_VERSION`은 3이다. V3는 V2 항목에 링크 변경 여부(`["unchanged"]` 또는 `["set", url]`)를 더한다. 기존 V1·V2 영수증은 그대로 검증하되, 링크를 바꾸는 요청은 V1·V2 영수증과 같은 작업으로 확인하지 않는다. snapshot hash version은 2 그대로다.
- 플레이어: `MixsetPlayer`는 링크를 과제와 같은 `VideoPlayer`(YouTube 플레이어, SoundCloud 위젯 — 세트는 곡 목록 높이)로, 오디오를 브라우저 기본 `<audio>` 조작부로 재생한다. 둘 다 `seekRequest`(누를 때마다 새 객체)와 `onPositionReaderChange` 계약을 따르고, 오디오는 metadata가 읽히기 전의 이동 요청을 보류했다가 적용한다. 상세는 매체가 있는 믹스셋 글의 본문 위에 플레이어를 두고, 목록(`MixsetFeedbackCard`)의 링크 글은 재생 버튼을 누른 줄에만 iframe을 만든다. 오디오 글은 기존 인라인 재생이고, 매체 없는 글은 "재생할 매체 없음"이다.
- 댓글 시점: `comments.time_marker_seconds`(nullable 정수 초). `parseTimeMarker`는 빈 값을 시점 없음으로, `h:mm:ss`·`m:ss`·정수 초를 0~86399(23:59:59)로 받는다. `createComment`는 시점이 있으면 FEEDBACK이고 `media_url`이 있는 글인지 먼저 확인하고, INSERT의 `post_id` 서브쿼리에서 휴지통 여부와 함께 다시 확인한다. 재전송 비교에도 시점을 넣는다. 댓글 form은 매체가 있는 믹스셋 글에서만 "시점" 칸(현재 위치·직접 입력·비우기)을 보이고, 초안에 시점을 함께 저장하며 내용이나 시점이 바뀌면 operation ID를 새로 만든다. 시점 댓글의 시점 버튼은 플레이어를 그 위치로 옮겨 재생한다. 댓글은 작성 순으로 읽는다.
- `0020_comment_time_markers`: `comments`에 `time_marker_seconds`와 CHECK `comments_time_marker_check`(NULL 또는 정수 0~86399)를 ADD COLUMN으로 더하고 index `comments_post_created_idx`(`post_id`, `created_at`)를 만든다. table을 다시 만들지 않아 기존 행과 `comments` trigger가 그대로다. 이 index는 게시물별 댓글을 작성 순으로 읽는 조회를 받친다. `db:check`가 채워진 0019 DB에서 0020 upgrade·CHECK·기존 행 보존을 검사한다. 댓글 조회·작성이 이 column을 읽으므로 운영에서는 코드 promotion 전에 적용한다([배포 가이드](./DEPLOYMENT.md)).
- 미검증: 실제 YouTube·SoundCloud 재생·이동·위치 읽기, iOS 오디오 로드, 브라우저 화면(모바일 하단 댓글 막대 높이), remote D1 적용.

## 커뮤니티 댓글 답글(2026-11-19)

- 데이터(`0033_comment_replies`): `comments.parent_id`(nullable text, FK 없음)와 index `comments_parent_idx`. 원 댓글은 NULL, 답글은 원 댓글 ID다(한 단계). FK를 두지 않은 이유: 원 댓글을 지워도 다른 사람의 답글은 남겨야 하고, `0012`의 `comments` trigger(휴지통 게시물의 댓글 삭제 차단)를 다시 만들지 않으려는 것이다. FK cascade로 답글을 지우면 계정 삭제가 휴지통 게시물에서 그 trigger에 막힌다. ADD COLUMN·CREATE INDEX뿐이라 기존 행·trigger가 그대로다. `db:check`(`scripts/migration-check/comment-replies.mjs`)가 채워진 0032 DB에서 0033 upgrade, 칸 모양·FK 불변·index 사용, 원 댓글 삭제 뒤 답글 보존을 검사한다. 댓글 조회가 이 칸을 읽으므로 운영에서는 코드보다 먼저 적용한다([배포 가이드](./DEPLOYMENT.md)).
- 작성(`createComment`): form의 `parentId`를 `findReplyRoot`로 같은 게시물의 원 댓글까지 올린다(답글의 답글도 원 댓글 묶음). 원 댓글이 없으면 거부하고, INSERT의 `post_id` 서브쿼리가 같은 자리에서 원 댓글(`parent_id IS NULL`, 같은 게시물)을 다시 확인한다(별칭 SQL, 아니면 `post_id`가 NULL이 되어 저장 실패). 답글의 결정적 ID는 `["community-comment-reply", 작성자, 게시물, 원 댓글]`이고 재전송 비교에 `parent_id`를 넣는다. 원 댓글이 지워진 뒤의 같은 작업 재전송은 남아 있는 그 답글로 회수한다. 답글에는 시점을 받지 않는다.
- 삭제(`deleteComment`)는 바뀌지 않았다(본인·관리자, 즉시 삭제). 계정 삭제도 지우는 사람의 댓글만 지운다. 남은 답글의 `parent_id`는 사라진 ID를 가리킨다.
- 알림 대상(2026-11-20 사용자 결정): 답글 form은 "답글"을 누른 답글 id(`replyToId`)를 함께 보내고, 같은 묶음의 답글이면 그 작성자도 "내 댓글에 답글"을 받는다(한 사람 한 건, 우선순위는 그대로). 글쓴이 본인의 댓글에는 "내 글에 새 댓글"을 보내지 않는다. 답글을 쓰는 사이 원 댓글이 지워지면(목록에서 사라졌거나 등록이 그 이유로 거절됨, `CommentForm`·`CommentThreads`) 입력을 남기고 새 댓글로 옮기거나 버리는 선택을 그 자리에 보인다. 검증: `push-events.integration.ts`, `portal-media-community.integration.tsx`.
- 화면(`src/components/community/CommentThreads.tsx`): `groupCommentThreads`가 작성 순 행을 원 댓글 묶음으로 모으고, 원 댓글이 없는 답글은 첫 답글 자리의 "삭제된 댓글입니다" 묶음(새 답글 없음)으로 둔다. 답글 입력(`CommentForm` 답글 모드)은 한 번에 하나, 초안 key는 `community-comment` + `<게시물>:reply:<원 댓글>`이며 "@이름"은 입력이 비었거나 앞서 넣은 그대로일 때만 바꾼다. 닫으면 연 버튼으로, 등록하면 새 답글로 초점을 옮긴다. 파형 표시는 원 댓글의 시점만 쓴다. 캔버스 `CommunityReplies`.
- 검증: `src/lib/community-comment.test.ts`(묶음), `src/test/document-workflow.integration.ts`(한 단계·시점 거부·다른 게시물·재전송·원 댓글 삭제 뒤 보존과 거부), `src/test/push-events.integration.ts`(받는 사람 우선순위), `src/test/portal-media-community.integration.tsx`(묶음·지워진 자리·한 입력·@이름·Esc·묶음별 초안·등록).

## 미니 플레이어 아래 여백(2026-11-19)

- `html[data-mini-player="on"]`의 아래 여백은 셸의 본문 칸(`.app-content`, `AppSidebar`·`AppShellSkeleton`)이 갖는다. 전에는 `body`가 가져 sticky 사이드바·머리줄의 containing block(셸 div) 밖에 있었고, 화면 끝까지 내리면 그 여백만큼 사이드바·머리줄이 위로 밀렸다. 셸이 없는 화면은 `body:not(:has(.app-content))`가 그대로 갖는다(`:has`를 모르는 브라우저가 셸 규칙까지 버리지 않게 따로 쓴다). `src/components/player/mobile-dock-css.test.ts`가 규칙을 지킨다.

## 수업 도구·비밀 메모·녹음 시점(2026-11-02)

- 비밀 메모: `instructor_memos`·`instructor_memo_revisions`의 학생 전체·학생 날짜 행을 `FullEditor`로 쓴다. 관리자·활성 학생을 검증하고, 노트 수업 도구 호출은 현재 그룹·멤버와 저장된 노트 날짜까지 확인한다. HTML 정화 후 20만 자 상한, 1.5초 자동 저장, 최초 중복 INSERT 방지 및 CAS를 적용한다. 이전 노트 행은 읽기 전용이며 원본 노트 삭제와 함께 정리된다. “날짜 메모로 합치기”는 선택 학생의 현재 날짜 행 뒤에 원본 링크가 달린 머리 문단과 원문을 덧붙여 새 이력을 만든다. 본문·보존된 이력의 원본 링크로 중복을 확인한다.
- 날짜별 메모(FR-047, `0043`): 노트와 메모 메뉴, 학생 상세가 `(student_id, memo_date)` 행과 actor별 `date:<학생>:<날짜>` 초안을 공유한다. `note-memo-date.ts`는 저장한 지정 날짜의 UTC 달력 날짜 또는 KST 작성일을 반환한다. 새 노트는 첫 저장 전 유효한 날짜로 쓸 수 있다. CRDT 후보 날짜와 서버에서 다시 읽은 head를 대조하고, 날짜 변경은 다른 기기의 편집이어도 공동 편집 저장 담당이 우선 처리한다. 저장된 날짜를 확인하는 동안 학생 전체 메모와 기존 날짜의 독립 메모는 열 수 있다. 열린 편집기에 마지막 입력이 있으면 원래 초안 키로 flush한 뒤 사용자가 날짜를 고른다. 페이지를 떠날 때는 아직 직렬화되지 않은 입력을 초안 보관 검사에 먼저 넘긴다. `MemoEditorOwner`는 같은 탭에서 같은 행을 하나만 편집하게 하고, 다른 탭에는 행 키만 보내 깨끗한 곳에서 서버 판본을 확인한다. “이 날 노트”는 선택 학생 또는 현재 그룹의 개인·그룹 노트를 휴지통 제외 10건씩 읽는다.
- 관리자 메모 화면(`/dashboard/admin/memos`, `AdminMemoBoard`): `getAdminMemoBoard`가 `requireAdmin` 뒤 수강 중 학생(`listActiveStudentProfiles`), 고른 날짜의 KST 하루 `lessons`, `listDatedInstructorMemosForStudents`(그 날짜·최근 30개, 빈 내용 제외)를 함께 읽는다. 날짜는 `dayNumberFromKey`로 확인하고 아니면 오늘, 학생은 수강 중 목록에 있을 때만 고른다. 날짜·학생은 주소(`buildAdminMemoHref`, 오늘이면 date 생략)에 두고 Link·`useProgressRouter`로 옮긴다. 편집은 같은 `InstructorMemoEditor`(key `학생:날짜`, 초안 key 같음)이고 저장 뒤 `router.refresh()`로 점·목록을 다시 받는다. 바깥 캘린더 구독은 읽지 않는다. 업무함 `UpcomingLessonItem`이 `kstTodayKey(row.at)`로 메모 링크를 만든다. 검증: `student-action-boundary.integration.ts`(정렬·잘못된 날짜·학생 아닌 대상·학생 세션 거절).
- 과제 제출 고치기(FR-018, 2026-11-27): 잠금은 `isSubmissionEditLocked`(피드백 수)와 쓰기 조건 `assignmentHasNoFeedback`로 피드백만 본다. 고치기 UPDATE가 `reviewed_at`을 NULL로 돌리고, 고치기 전에 확인함이었으면 `assignmentRevised` 푸시(tag `submission:<id>`)를 관리자에게 보낸다. 지우기는 그대로 `assignmentAwaitingReview`(확인함 포함)로 막는다.
- 마감 없음(FR-018·019, `0042_assignment_no_due`): 한 번 과제는 form `noDue=1`이면 `due_at` NULL. 정기 규칙은 `has_due`(기본 1, CHECK `has_due = 1 OR due_time = '23:59'`)이고 planner는 회차마다 `boundaryAt`(회차 날짜의 `due_time`)과 `dueAt`(마감 없음이면 null)을 만든다. floor 필터·정리 DELETE는 `boundaryAt`/`firstOpenNoDueOccurrenceDate(now)`로 같은 경계를 쓴다. 화면 표시는 `formatAssignmentDue`.
- 타이머·시점 넣기: `useLessonTimer`(노트별 localStorage, 시작 시각+누적으로 계산)와 `insertLessonLine`(`insertContentAt`으로 커서 줄 다음에 새 문단). 넣을 편집기는 `data-lesson-target`(note·memo) 중 마지막 focus(메모는 지금 보이는 탭)이고, 비공개 메모에 초점이 있을 때 공유 노트의 트랙·피드백·전환 단축키는 실행하지 않는다. Tiptap이 `.ProseMirror`에 붙인 `editor`를 쓴다. 단축키 ⌥T·⌥N·⌥P는 `event.code`로 받는다.
- 시점 꾸밈: `LessonTimestamp` extension(모든 `FullEditor`)이 `[m:ss]`·`[h:mm:ss]`에 decoration(`lesson-timestamp`, `data-lesson-seconds`)만 붙인다. schema·저장 HTML·서버 복원 변환은 그대로다. 공동 편집 room이 비어 정적 HTML로 보이는 읽기 화면에는 꾸밈이 없다.
- 녹음 재생: `RecordingDock`이 노트 본문 DOM(편집·읽기 화면)에서 첫 YouTube·SoundCloud 링크(`a[href]`·영상 블록 iframe)를 MutationObserver로 찾고, 시작 위치(`t`·`start`·`#t=`)를 offset으로 더해 `VideoPlayer`의 `seekRequest`로 이동한다. 재생 칸은 찾는 범위 밖에 둔다.
- 과제 피드백 찍어 두기: `useFeedbackMarks`가 관리자·과제별 시점 목록을 localStorage에 두고, 고르면 시점 칸을 채우고 그 위치로 이동한다. 성공 제출한 시점은 목록에서 뺀다. 서버·피드백 초안 계약은 그대로다.
- 미검증: 실제 YouTube·SoundCloud 이동, 브라우저 화면(넓은 화면 옆 칸·좁은 화면 서랍), remote D1 `0022` 적용.
- 라이브 큐(2026-11-11, 캔버스 `AdminNoteLesson`·`MobileAdminNoteLesson`): `lesson-structure.ts`가 노트 문서 맨 위 블록에서 세트 구조를 읽는다. 트랙 = 제목 `트랙 N`(또는 옛 형식 문단 `▸ 트랙 N`), 전환 = `⇄`로 시작하는 blockquote, 그 밖의 블록은 곡 피드백(목록은 항목 단위로 센다). 결과는 문서 node별 WeakMap cache라 `useSyncExternalStore` snapshot이 안정적이다(`useLessonNoteStructure`, 편집기 `transaction` 구독이라 공동 편집 변경도 따라간다). 넣기(`insertNextTrack`·`insertSongFeedback`·`insertTransitionNote`·`insertLessonTag`)는 커서가 아니라 마지막 트랙 구간(뒤쪽 빈 줄 제외) 기준이고, 넣은 뒤 구조를 다시 읽어 커서를 둔다. 트랙 번호는 본문 최댓값+1이며 `useLessonTimer`는 더 이상 번호를 들고 있지 않는다(예전 localStorage의 `nextTrack`은 무시). 꾸밈은 `LessonTimestamp` extension의 node decoration(`lesson-track`·`lesson-transition`)과 읽기 화면 `markLessonBlocksHtml`(정화 뒤 고정 class만 더함)로 같은 CSS를 쓴다. schema·저장 HTML·sanitize allowlist는 그대로다. 패널 버튼·태그는 `mousedown` 기본 동작을 막아 편집기 커서 줄을 지킨다. 좁은 화면 아래 막대(`.lesson-live-bar`)는 휴대폰 편집 중(`data-editor-dock`) 서식 줄 위로 올라간다.

## 웹앱 푸시 알림(2026-11-09)

- 웹앱: `public/manifest.webmanifest`(정적 파일, layout `metadata.manifest`가 링크; standalone, `/dashboard` 시작, SL 아이콘 `public/icons/` 512·192·apple 180), 루트 layout의 `appleWebApp`·`themeColor`(`src/lib/web-app-theme.ts`). `public/sw.js`는 `push`·`notificationclick`만 다루고 fetch를 가로채거나 캐시하지 않는다. 알림 클릭은 같은 출처 경로만 열고 열린 창을 먼저 쓴다. proxy matcher는 `sw.js`·`manifest.webmanifest`를 로그인 검사에서 뺀다.
- 저장: `push_subscriptions`(`0024`, endpoint unique·https·2048자, p256dh 65바이트·auth 16바이트 base64url, profile FK cascade, 계정 삭제 batch에서 명시 삭제). 같은 endpoint를 다른 계정이 켜면 그 계정으로 옮긴다. endpoint는 알려진 푸시 서비스 host(FCM `fcm.googleapis.com`, Mozilla `push.services.mozilla.com`, Apple `push.apple.com`, WNS `notify.windows.com`과 그 하위 host)의 https 기본 포트 주소만 받고, 등록할 때와 보낼 때 모두 확인한다(`isAllowedPushEndpoint`, 2026-11-14 사용자 결정: 임의 주소 등록으로 서버가 그 주소에 요청하는 것을 막는다. 목록에 없는 브라우저는 알림을 켤 수 없다). 테스트 알림은 계정별로 세어 한도를 넘으면 보내지 않는다(`isTestPushAllowed`, 새 binding 없이 `PASSWORD_ATTEMPT_RATE_LIMITER`를 `push-test:<계정 id>` key로 함께 쓴다).
- 발송(`src/lib/push/`): `web-push-crypto.ts`가 WebCrypto만으로 RFC 8291 aes128gcm 한 record(4096, 부록 A 벡터와 바이트 일치 테스트)와 RFC 8292 VAPID ES256 JWT(aud=푸시 서비스 출처, 12시간)를 만든다. `send.ts`는 TTL 24시간·Urgency normal로 보내고 2xx=sent, 404·410=gone(행 삭제), 그 밖=failed(`failure_count`+1, 10회면 삭제). `notify.ts`의 `notifyPush(audience, message, { excludeProfileId })`는 `after-response.ts`(Next `after` → Workers waitUntil)로 응답 뒤 보내고 실패는 log만 남긴다. 발송 결과는 모든 기기 발송이 끝난 뒤 `recordPushOutcomes`가 결과 종류(sent·gone·failed)별 statement로 묶어 남긴다(기기마다 DB를 왕복하지 않는다, id는 90개씩 나눔). 키(`VAPID_PUBLIC_KEY`·`VAPID_PRIVATE_KEY`, 연락처 `VAPID_SUBJECT` 없으면 `AUTH_URL`)가 없으면 DB를 읽지 않고 끝낸다. 설정값은 `runtime-env.ts`(캘린더 동기화와 공용)로 읽는다.
- 이벤트: `createFeedback`·`createAssignmentTask`·`submitAssignmentTask`·`submitAssignment`·`createQnaThread*`·`createQnaReply`·`createLesson`·`rescheduleLesson`·`moveLesson`·`createPost(ANNOUNCEMENT)`가 새로 저장했을 때만(재전송·replayed 제외) 부른다. 정기 과제 회차 생성·수정·삭제는 알리지 않는다.
- 화면: 계정 메뉴 "알림 설정"(`src/components/push/`). 이 기기 상태(지원·iPhone 홈 화면 추가 필요·차단·키 없음·꺼짐·받는 중)를 읽고, 켜기는 권한 요청을 버튼 handler의 첫 await로 둔다. 이 기기 구독의 주인 계정을 localStorage(`portal:push-owner`)에 두고, 화면을 열 때 주인이 다르면 구독을 해제(→ 410으로 서버 행 정리), 같으면 서버에서 빠진 구독을 다시 등록한다. 로그아웃 확인 뒤에도 해제한다.
- 종류별 끄기(`0025`): `push_muted_categories(profile_id, category)` 행이 있으면 그 종류를 끈 것이다(CHECK로 `PUSH_CATEGORIES`만, 계정 cascade·계정 삭제 batch 명시 삭제). `PushMessage.category`로 `listPushTargets`가 끈 계정을 빼며 테스트 알림은 보지 않는다. `setPushCategory` action은 본인 계정만 바꾼다. 끈 계정 조회는 종류만 조건으로 읽고, 대상 계정 id는 90개씩 나눠 읽는다(D1의 statement당 bind 100개 한도, 2026-11-14).
- 커뮤니티: `createPost`(공지 외)는 `everyone`(글쓴이 제외), `createComment`는 글쓴이(“내 글에 새 댓글”)와 그 글의 다른 댓글 작성자(“새 댓글”)에게 보낸다. 답글이면 원 댓글 작성자(“내 댓글에 답글”)가 먼저이고, 한 사람에게는 위 순서로 하나만 보낸다(모두 `community_comment` 종류).
- 알림을 누르면 여는 곳(`messages.ts`): 댓글·답글은 `/community/<postId>#comment-<commentId>`(`CommentThreads`가 그 댓글로 옮기고 초점을 둔다, 게시물 화면은 `RouteAutoRefresh intervalMs={null}`로 앱 복귀 때만 다시 받는다). Stann이 받는 제출은 `buildAssignmentQueueHref(…, ADMIN_WORK_QUEUE_PATH)`(업무함 과제 큐). 레슨 예약·이동은 학생이면 `calendarItemHref(date, item)`, Stann이면 `adminCalendarItemHref(studentId, date, item)`(`/dashboard/admin?section=schedule&view=calendar&student=&date=&item=`)다. 관리자 포탈은 이 `date`·`item`을 그 학생 일정의 첫 화면에만 적용하고(`resolvePortalDeepLink`·`resolveStudentDeepLink`), 다른 학생을 고르면 버리고 주소에서도 지운다.
- 안내 줄(`PushPromptBanner`): 지원 기기·권한 미선택·14일 안 "나중에" 없음일 때만 보이고, 서버 공개키를 미리 받아 "알림 받기" 클릭의 첫 await를 권한 요청으로 둔다(`enable-device.ts`, 설정 스위치와 공용). iPhone Safari 탭은 `portal:open-notification-settings` 이벤트로 설정 시트를 연다.
- 키 생성: `node scripts/generate-vapid-keys.mjs`(표준 출력만). 키를 바꾸면 기존 기기 구독은 모두 다시 켜야 한다.
- 미검증: 실제 iPhone(홈 화면 앱)·안드로이드 수신, 운영 푸시 서비스별(Apple·Mozilla) 응답.

## 실시간 공동 편집(2026-11-01)

2026-11-01 사용자 결정("노션처럼 초안 선택 없이 자동으로")으로 노트·가이드·게시물 수정·새 게시물·새 Q&A 질문(전체 화면·인라인/가이드 슬라이드)·Q&A 답변 편집을 Yjs 공동 편집으로 옮겼다. 편집기는 Tiptap Collaboration·CollaborationCaret이다. 설계 원본은 `.docs/goals/realtime-collab-editing/design.md`다.

### 구조

- 브라우저: `Y.Doc` + `y-indexeddb`(기기 보관, owner·room별. 복원은 같은 문서의 편집이라 이름을 바꾸지 않는다) + `CollabProvider`(`src/lib/collab/client/provider.ts`). 연결마다 `POST /api/collab/token`을 부르고 `/api/collab/ws/<key>`에 `[portal-collab, <token>]` subprotocol로 접속한다. 연결은 최대 1시간 뒤 room이 닫고 클라이언트가 새 토큰으로 다시 연결한다.
- `worker.ts`: `/api/collab/ws/`로 시작하는 요청만 가로채 토큰을 확인하고 `DOC_ROOMS.idFromName(key)`의 `DocumentRoom`으로 넘긴다. 그 밖은 OpenNext가 처리한다. binding이 없으면(`next dev`) 토큰 route가 `{ collab: false }`를 돌려주고 편집기는 혼자 모드(기기 보관 + 이 탭이 저장)로 동작한다.
- room key: `note:<id>`, `guide:<id>`, `post:<id>`(수정 작업본), `draft:<post|qna-thread|qna-reply>:<ownerId>:<scope>`(새 문서).
- `DocumentRoom`(`document-room.ts`, 로직은 `room-core.ts`): WebSocket hibernation을 쓰는 SQLite DO. update는 반영 즉시 저장하고 다른 소켓에 전달하며, 쌓인 update가 1 MiB이거나 1,000개이거나, 200개 이상이면서 snapshot의 절반(최소 64 KiB)을 넘으면 snapshot으로 압축한다(작은 입력이 많은 긴 노트에서 snapshot 전체를 자주 다시 쓰지 않게, 2026-11-23). 메시지 2 MiB, room 8 MiB를 넘으면 `too-large`로 닫는다. 저장 HTML 상한(800 KiB)은 기존 action이 그대로 지킨다.
- 읽기 소켓은 sync step2·update를 반영하지 못한다(`error read-only`). awareness는 서버가 정리한다: `userId`는 토큰 값으로 덮고, `canSave`는 쓰기 소켓만 켤 수 있고, 소켓은 자기 client id의 상태만 쓰며, hibernation에서 깨어나면 소켓 attachment에서 복원한다. attachment에는 커서를 뺀 상태(이름·`canSave`, 600자 상한)와 clock도 남겨, room이 메모리에서 내려갔다 깨어나도 새로 들어온 사람이 저장 담당·참여자를 바로 안다. 그래서 클라이언트 awareness heartbeat(15초 재전송)는 끈다(2026-11-23). 소켓이 닫히면 그 커서를 지운다. 1005·1006 close code는 다시 보내지 않는다.

### 저장 탭 선출과 room 세대

- 노트·가이드: awareness `canSave`(쓰기 권한 + 서버 동기화 완료)를 알린 연결 중 clientID가 가장 작은 탭 하나가 저장한다(`useCollabAutosave`). 문서가 바뀌면 기존 action(`updatePrivateNote`·`createPrivateNote`·`updateGuidePage`)으로 저장하며 sanitize·크기·ledger·권한·revision(저장당 하나)은 그대로다. 노트는 room이 내용을 보관하는 동안(혼자 모드 제외) 입력이 2분 멈추면 / 이어서 입력해도 10분마다 / 편집기 밖으로 포커스가 나가거나 탭을 가리거나 떠날 때 저장하고, 저장 대기만으로는 이탈을 막지 않는다(room 보관). 가이드와 혼자 모드는 1.5초 쉼 / 최대 10초이며, 가이드 작업 탭이 가려지면 대기 중인 저장을 바로 시작한다. 노트 저장 성공 뒤 같은 학생 노트의 `UPDATE` 이력을 솎는다: 최근 7일은 10분 구간마다, 90일까지는 하루(KST)마다 가장 늦은 하나만 남기고 90일이 지난 것은 지운다. 최신 이력과 CREATE·복원·휴지통 이력은 남고, `0021` trigger가 같은 범위만 삭제를 허용한다. 같은 내용이면 저장하지 않고, 연결이 끊긴 동안에는 저장하지 않는다(오래된 HTML이 head를 덮지 않게). `VERSION_CONFLICT`는 선택창 없이 head를 다시 읽어 한 번 더 저장한다.
- room 세대(generation)는 D1의 lifecycle 표지(해당 노트·게시물의 RESTORE_REVISION revision 중 최대 revision, 없으면 0)이고 room 저장소가 소유한다(시드된 room은 복원 적용으로만 바뀐다). 같은 값을 Y meta `lifecycle`에도 복원 update·시드와 같은 transaction으로 쓴다. 저장 요청은 본문·칸과 같은 동기 구간에서 읽은 스냅샷의 `lifecycle`을 `collabEpoch` 칸에 싣고(재시도에서도 바꾸지 않음), 노트·게시물 저장 UPDATE(`alreadyCurrent` 경로 포함)가 같은 SQL 문 안에서 표지 = `collabEpoch`를 조건으로 건다(원자). 어긋나면 `COLLAB_STALE`로 거부한다. 클라이언트는 그 스냅샷을 보류했다가 복원이 문서에 들어오면 새 스냅샷으로 저장한다(입력은 계속). 정상 복원 대기가 끝나도 갱신 토큰의 세대보다 room이 뒤처지면 새 토큰으로 다시 연결해 복구한다. 저장 hash도 lifecycle을 포함한다. 칸이 없는 요청과 binding이 없는 환경은 확인하지 않는다.
- 게시물 수정: room은 작업본이고 "변경사항 저장"이 게시(version·fingerprint 검증)한 뒤에도 그사이 바뀐 입력을 유지한다. 제목·본문·링크가 바뀐 충돌은 작업본을 확인한 뒤 직접 다시 저장한다. "취소"는 화면만 닫고 작업본은 남긴다(함께 쓰는 작업본을 한 화면이 되돌리면 다른 기기·편집자의 입력이 사라진다). 게시하지 않은 수정만 버리는 경로는 수정 화면의 "게시된 글로 되돌리기"다(2026-11-13 사용자 결정): 작업본이 게시본과 다를 때만 보이고, 함께 고치던 사람의 입력도 사라진다는 확인을 거친 뒤 `getPostCollabSeed`로 최신 게시본을 다시 읽어 작업본의 본문·제목·링크를 그 내용으로 바꾸고 room에 저장됨을 알린다(이력 복원이 다시 가능해진다). 최신 게시본을 읽지 못하면 아무것도 바꾸지 않는다. 되돌린 뒤에도 수정 화면에 머문다. 새 게시물·Q&A 질문·답변은 등록 버튼이 기존 create action을 부르고, operationId를 room meta에 두어 어느 기기에서 등록해도 한 번만 생성되며 성공 뒤 보낸 그대로인 작성본만 비운다. 이때 작업 ID·제목·본문의 서명을 room meta에 남긴다. 다른 기기에서 서명과 다른 글을 쓰고 있었다면 비우기 전에 이전 초안 보관함에 복구본을 남기고, 보관에 실패하면 그 기기에서 병합을 보류한다.
- 새 노트는 결정적 생성 id(`deriveCreationResourceId`)로 첫 저장 전부터 room에 연결하고, 생성 id를 탭 sessionStorage에 두어 첫 저장 전 새로고침도 같은 room으로 돌아온다. 생성 뒤에도 key가 같아 편집기를 다시 마운트하지 않는다. 첫 저장 전 기기에 남기고 닫을 때는 이전 초안 보관함에도 복구본을 남긴다.

### 시드와 reset

- 빈 room은 클라이언트가 서버 head로 채운다. 본문 Y.Doc의 clientID는 `key+본문`, 칸(`meta` map: 제목·날짜 등)의 clientID는 `key+칸`에서 결정적으로 만들어 같은 head의 시드는 바이트가 같아 몇 번 합쳐도 한 번만 들어가고, 본문과 칸을 따로 시드해 서로 덮지 않는다. "시딩됨" 판단은 본문이 비었는지가 아니라 `meta.seeded`다. 시딩은 서버 동기화가 끝난 뒤에만 하며, 한 번도 연결한 적 없는 문서를 오프라인으로 열었을 때만 같은 결정적 시드로 기기 안에서 시작한다.
- 시드는 서버 head 중 lifecycle 표지가 room 세대와 같은 것만 쓰고 그 값을 meta `lifecycle`에 함께 넣는다. 처음 열 때 head 조회가 실패하면 1·2·4·8·15초 간격으로 다시 시도하고 "다시 시도" 버튼을 보인다. 시드 전 room만 토큰의 더 큰 lifecycle을 그대로 따른다.
- 이력 복원은 아래 "복원 = 같은 문서의 한 편집"을 따른다. 휴지통 이동은 room 상태를 보존한 채 연결만 닫고(4008), 열린 편집기는 같은 자리에서 잠긴 채(토큰 410) 되살림을 기다렸다가 다시 붙는다. 영구 삭제(노트·게시물)·가이드 삭제·학생 계정 삭제는 room 저장 상태를 지우고 모든 소켓을 닫는다. 옛 세대 토큰은 거부한다(close 4005, 새 토큰으로 재연결).

### 이전 초안과 이탈 보호

- 예전 로컬 초안과 `document_server_drafts`는 이 편집기들이 더 이상 읽거나 쓰지 않고 지우지도 않는다. 읽기 전용 "이전 초안 보관함"(`/dashboard/drafts`)이 로컬 초안·복구본·서버 초안(소유자 본인 것만)을 보여 주고 복사·삭제만 제공한다. 문서 외 form은 기존 로컬 초안을 쓴다.
- 저장 대기·저장 중·업로드 중, 연결이 끊긴 동안의 입력이나 입력 차단 상태가 있으면 `beforeunload`로 막는다(`useCollabLeaveGuard`). 공동 편집기에서는 Markdown 전환을 숨긴다.
- 읽기 전용 학생 노트(노트 페이지 `LiveNoteArticle`·학생 홈 캘린더 패널 `ReadOnlyNoteBody`)는 읽기 토큰으로 같은 room을 본다. 관리자가 학생 편집을 막은 노트에서 작성자가 아닌 학생에게 적용된다(FR-042). head 폴링(`useLiveNote`·`live-note-polling`)은 제거했다.

### 복원 = 같은 문서의 한 편집(2026-11-02, remount 없음)

설계 원본은 `.docs/goals/collab-no-restart/design.md`("v2 확정")다. 한 편집 세션 동안 Y.Doc과 편집기는 바뀌지 않는다(`key` remount·"불러오는 중" 차단·freeze 입력 잠금 없음).

- 복원 action(노트 `restorePrivateNoteRevision`, 게시물 `restorePostRevision`): ① room `/restore-begin`이 지금 상태 S를 복원 기록(`room_blob` `restoreBase`·`restoreMeta`)으로 남긴다(다른 복원이 60초 안에 진행 중이면 busy, 같은 작업의 재시도는 처음 S를 그대로 쓴다). ② 노트는 S가 마지막 저장과 다르면 서버가 S를 HTML로 만들어 일반 저장 경로(sanitize·CAS·lifecycle 조건)로 checkpoint revision을 남긴다. 빈 제목·본문·CAS 충돌이면 복원하지 않는다. 게시물은 S의 제목·링크·본문이 게시본과 다르면(미게시 작업본) 복원하지 않는다. ③ D1 원자 복원 → 새 revision R. ④ room `/restore-hold`가 지금 상태 C와 보관 token을 돌려주고 최대 3초 동안 들어오는 update를 큐에 둔다(소켓·입력은 막지 않음). 서버(`server-restore.ts`)가 `merge3(base=S, mine=C, theirs=복원본)`(S 뒤 동시 입력은 남기고, 칸 충돌은 동시 입력 쪽)으로 목표를 만들고 C 복제 doc(매번 새 clientID)에서 `updateYFragment` + meta(칸·`lifecycle=R`)로 update U를 만든다. ⑤ `/restore-apply`는 같은 보관 token이고 room lifecycle < R일 때만 U·lifecycle·기록 삭제를 한 transaction으로 먼저 저장하고, 성공한 뒤에 모든 소켓에 `restored`를 알리고 U를 전달하며 큐를 배출한다(저장이 실패하면 메모리·소켓은 그대로라 재시도가 같은 조건으로 적용한다). 큰 문서끼리 크게 다르면 병합의 블록 정렬은 LCS 표(상한 2백만 칸) 대신 선형 메모리 LCS(Hirschberg)를 써 같은 결과를 낸다. 바뀌지 않은 블록은 같은 Yjs 노드라 다른 기기의 커서·스크롤·undo가 유지된다.
- 서버 HTML 변환은 전역 DOM을 바꾸지 않고 `linkedom` 문서를 ProseMirror `DOMParser`/`DOMSerializer`에 직접 넘긴다. schema는 편집기와 같은 `full-editor-extensions.ts`에서 만든다.
- repair: 토큰 route가 권한 확인 뒤 room lifecycle이 D1보다 작으면(복원 commit 뒤 적용 전에 action이 끝남) 남은 복원 기록의 기준 S(없으면 지금 상태)로 같은 적용을 한 번 더 한다(읽기 사용자 요청도 room을 수렴시킨다).
- 이 기기 입력 보존과 선택: provider는 복원을 싣는 sync 메시지(`restored` 뒤 update, 끊긴 사이 복원이면 재연결 step2 — 다른 기기의 일반 update는 해당하지 않음)를 적용하기 바로 전 같은 동기 구간에서 알린다. 세대는 복원이 실제로 들어온 뒤에만 올려, 알림만 받고 끊기면 다시 연결할 때 같은 처리를 한다. 그 순간 confirmed는 복원 기준 C와 같다(이 소켓의 ack된 update는 C에 들어갔고 ack 전·미전송 입력만 밖). 클라이언트는 그때의 confirmed·doc을 잡고, U가 들어온 뒤 `merge3(C, 이 기기 상태, 복원 결과 T)`로 의도한 문서를 만들어 같은 doc에 맞춘다(CRDT가 가린 삭제된 부모 안 입력·통째로 바꾼 문단도 남김). 겹친 입력이 있으면 화면 아래 떠 있는 비차단 안내(`role="status"`, 레이아웃 밖)로 "내 입력 유지/제거"를 고르게 하고, 제거는 되살린 직후 문서를 기준으로 그 뒤 고친 블록·다른 기기 입력을 남긴 채 이 기기 입력만 빼며 전용 `Y.UndoManager`(본문 fragment + meta, 선택 origin만)로 [되돌리기]할 수 있다. 겹친 입력이 없으면 "되돌렸습니다" 안내만 보인다. 연결이 끊긴 사이 복원되면 hello 세대 증가로 같은 처리를 한다. 재적용이 끝날 때까지 자동 저장만 미룬다.
- 제자리 rebase(오프라인 첫 열기·room 계보 변경): provider가 room 상태를 live doc 대신 staging으로 받고, Web Lock 아래 room sv에 없는 이 기기 전용 최상위 블록만 지운 뒤(room 노드는 지우지 않음) room 상태를 적용하고 3-way 결과로 맞춘 다음 일반 동기화를 시작한다. 한 transaction이라 중복 본문이 그려지지 않는다. 지워지는 이 기기 전용 블록 안의 커서는 편집기가 전후 알림(`portal-collab-rebase`)으로 (최상위 블록 순번·offset)과 스크롤을 기억했다가 되살린다.
- 입력 연속성: 편집기·칸 잠금은 읽기 권한·권한 없음·휴지통만이다. 연결 중·오프라인·동기화 중·복원 재적용 중에도 입력을 받아 이 doc에 쌓았다가 전송한다. `ready`는 첫 로드에만 false다. 읽기로 강등되면 같은 편집기를 그 자리에서 읽기 전용으로 바꾸고, 보내지 못한 입력은 보관함 사본으로 남기며 이탈 보호를 유지한다.
- 업로드: 공동 편집기에서는 업로드 도중 복원·재연결이 있어도 편집기가 그대로라 결과가 끝난 시점의 선택 위치에 들어간다. 편집이 잠긴 동안 끝났거나 넣기가 실패하면 버리지 않고 보류하며 "아직 넣지 못했습니다" 안내와 이탈 보호를 유지하고, 잠금이 풀리면 넣는다.

### 확인 저장본·lease·보관 격리·알림(2026-11-01 남은 한계 L1~L10)

- 확인 저장본(L2·L8·오프라인): 기기마다 서버가 update ack한 확인본(shadow doc)을 따로 둔다(room에서 온 sync payload는 live doc에 no-op이어도 확인본에 직접 넣는다). 오프라인으로 처음 열거나 계보가 바뀌면 이 기기의 서버 미확인 변경만 새 head 위에 3-way(최상위 블록 LCS + 글자 단위)로 다시 적용한다. 겹친 블록은 양쪽을 남기고 안내하며, 칸(제목·날짜 등) 충돌은 복구본을 남긴다. 같은 기기의 여러 탭은 Web Lock과 resync·ack로 한 번만 적용하며(잠금 안 resync·ack 실패는 적용·삭제 없이 2초 뒤 재시도), 미확인 변경이 없으면 복구본을 만들지 않는다. 복구본은 칸을 다시 적용하지 못했거나 재적용이 금지된 경우(휴지통·권한 거부)에만 남는다.
- 재적용 재시도(2026-11-13): 복원과 겹친 입력을 되살리는 작업은 병합을 넣은 문서를 작업에 표시해 두고, ack를 받지 못해 다시 시도할 때 같은 문서에는 다시 합치지 않고 ack만 기다린다(그 사이 고쳐 쓴 문서가 theirs가 되면 3-way가 이미 넣은 블록을 한 번 더 붙이거나 지운 블록을 되살린다). 3-way도 같은 (base, mine)을 그 결과 위에 다시 병합할 때 되도록 바뀌지 않게 한다. 내가 넣기만 한 블록 묶음이 넣은 자리 옆의 상대 변경 구간(양옆에서 가장 가까운, 상대 쪽에도 그대로 있는 블록 사이)에 이미 이어져 있으면 다시 넣지 않고, 겹친 구간에서도 그 구간에 이미 있는 내 블록은 다시 붙이지 않는다. 글자 단위는 base의 같은 구간을 상대도 바꿨고 그 글의 앞이나 끝에 내가 넣은 글이 그대로 있으면 반영된 것으로 본다(내가 지우기만 한 경우는 제외). 문서 전체에서 같은 블록을 찾지 않으며 삽입과 옆 블록 교체를 한 충돌로 묶지도 않는다(블록 이동과 "남이 고치는 문단 앞에 한 줄 넣기"가 깨지지 않게). 보장은 아니다: 넣은 뒤 지우거나 고친 것은 처음부터 달랐던 것과 세 문서만으로 구분되지 않으므로, 편집 세션이 다시 시작된 뒤(다른 탭·다시 마운트)의 재병합은 내 블록을 한 번 더 남길 수 있다. 독립된 두 편집에서 달라지는 결과는 양쪽에 똑같이 있는 블록이 상대 변경 구간 옆에서 두 번이 아니라 한 번 남는 경우뿐이다.
- 연결 쉬기: 탭이 가려진 지 60초, 또는 보이는 채 활동(pointer·key·wheel·touch·focus) 없이 5분이 지나면 provider가 소켓을 놓고 `paused`가 된다. 보이는 탭은 awareness에 다른 계정 사람이 있으면 5분 기준을 적용하지 않고 30초마다 다시 본다(같은 계정의 다른 탭은 세지 않음, 가려진 탭의 60초 기준은 그대로)(lease renew·재연결 없음 → room이 hibernation). 동기화 완료·미전송/ack 대기 없음·staging·복원 대기 없음일 때만 쉬고, 아니면 30초 뒤 다시 본다. 활동·탭 복귀·이 기기 doc 변경·`reconnect()`가 즉시 다시 연결한다(일반 재연결 경로, step2가 쉬는 동안의 차이를 맞춘다). 쉬는 탭은 `canSave`가 꺼져 저장 탭이 다른 연결 탭으로 넘어간다.
- lease(L4): 권한은 150초 서명 lease다. 클라이언트가 60초마다 새 토큰으로 renew하고(더 새 발급 시각 `i`만 lease를 늘린다), 읽기 토큰으로 renew되면 같은 연결을 읽기로 강등한다(다시 올리지 않음). alarm이 renew 없는 조용한 소켓을 닫는다. 로그아웃하면 `/api/collab/token`이 401을 돌려줘 다른 탭의 편집기가 거부 상태로 잠기고 다시 로그인 안내를 보인다. 역할 변경·비활성화·소유권 이전 기능은 없어 lease가 일반 방어선이다.
- 기기 보관 격리(L5): IndexedDB·localStorage 이름에 owner를 넣고 owner 잠금을 둔다. 로그아웃·계정 전환·계정 삭제에서 해당 owner의 공동 편집 보관을 지우며, 계정 삭제 검증도 이를 포함한다.
- 알림 room(L6)인 `notify:qna:<threadId>`와 `notify:student-notes:<studentId>`에는 문서 본문을 싣지 않는다. 답글·상태 변경·노트 변경 action이 알림을 보내면 클라이언트가 해당 화면을 다시 받는다. 입력 중에는 미루고 재연결 때 seq·changedAt으로 놓친 알림을 따라잡는다. 학생별 목록은 서버 조회를 시작하기 전의 `getRequestNow()`를 첫 연결 기준으로 쓴다.
- 날짜 이동은 열린 room의 `noteDate` 칸을 같은 세대에서 D1 version 순서로 반영한다. 저장 충돌 재시도는 외부에서 바뀐 칸을 칸별 3-way로 보존한다.

### 알려진 잔여 위험

- 복원 기록이 남은 채 action이 끝나면 60초 동안 다른 복원이 busy로 거부된다. room 적용 전에 끝나면 그 사이 저장은 옛 lifecycle로 보류되고, 다음 토큰 발급(새 연결 또는 60초 renew)이 repair한다.
- room이 이미 받은 이 기기 입력(복원 준비 S 뒤, 복원 적용 전)은 다른 기기 입력처럼 서버가 복원 위에 합쳐 남기며 선택 안내 대상이 아니다. 선택 대상은 room이 아직 받지 못한 이 기기 입력이다.
- 같은 칸(제목·날짜)을 복원과 동시에 바꾸면 한 값만 남는다(동시 입력·이 기기 입력 쪽). 제거를 고르면 복원 값으로 돌아간다.
- Web Locks가 없는 브라우저는 같은 IndexedDB를 쓰는 탭 사이 중복 재적용을 resync·ack에만 의존한다.
- 알림 전달은 best-effort다. 노트 목록은 30초마다 다시 확인한다. 학생 홈과 Q&A의 연결이 유지되면 주기가 5분으로 늘어난다.
- 권한 회수는 lease(150초)만큼 늦을 수 있다(관리자가 학생 편집을 막는 경우는 즉시 내린다, 아래 노트 읽기 전용). 휴지통 이동과 영구 삭제는 즉시 닫는다.
- 운영 DO, 실제 hibernation 깨움(로컬에서 관찰할 수 없음), 실제 네트워크 단절·online 복귀, 모바일·Safari 실기기, 며칠 이어진 room은 미검증이다. 운영 배포는 [배포 가이드](./DEPLOYMENT.md)의 DO migration 승인 항목을 따른다.

## 시점 구간(2026-11-25)

- 공통 규칙: `src/lib/time-range.ts`의 `splitTimeRange`(구분자 `~`·`-`, 앞뒤 공백 허용, 한쪽이 비거나 셋 이상이면 형식 오류)·`formatTimeRange`·`describeTimeRange`(낭독용 "A부터 B까지")·`TIME_RANGE_ORDER_ERROR`. 한 점을 읽는 규칙은 화면마다 그대로다(피드백 `parseFeedbackSeconds`, 댓글 `parseTimeMarker`).
- 데이터(`0041_timestamp_ranges`): `feedbacks.time_marker_end`, `comments.time_marker_end_seconds`(nullable 정수). CHECK는 NULL이거나 정수이고 시작이 있으며 시작보다 커야 한다(댓글은 86399 이하). drizzle-kit이 만든 표 재구성 대신 `ADD COLUMN ... CONSTRAINT CHECK`로 써서 기존 행과 trigger를 그대로 둔다(`0020`과 같은 방식). 시작 칸·index는 그대로라 정렬·이동·`splitFeedbackByEntry`가 바뀌지 않는다.
- 피드백: `parseFeedbackTimeRange`가 `{timeMarker, timeMarkerEnd}`를 돌려주고 `createFeedback` 재전송 비교·`updateFeedback`의 같은 값 확인과 CAS 조건에 끝을 넣는다. `expected.timeMarkerEnd`가 없으면(끝을 모르는 옛 화면) 끝 없음으로 본다. 시점을 비우면 끝도 지운다.
- 댓글: `parseTimeMarkerRange`(`src/lib/community-mixset-media.ts`)가 `{seconds, endSeconds}`를 돌려준다. 형식 오류 문구는 구간 쓰는 법도 알린다. INSERT·답글 재전송·같은 작업 재전송 비교에 끝을 넣고, 답글 시점 거부는 그대로다(끝은 시작이 있어야 하므로 함께 거부된다).
- 화면: 피드백·댓글 시점 칸에 시작 한 점만 있으면 "여기까지"가 보이고 지금 재생 위치를 끝으로 붙인다(끝이 시작 이하이면 안내만). 칩·파형 popup은 `formatTimeRange`, aria-label은 `describeTimeRange`를 쓴다. 파형은 연 표시에 `widthPercent`가 있으면 `span[data-waveform-range]` 띠를 그린다(pointer-events 없음).
- 수업 노트: `LESSON_TIMESTAMP_PATTERN`이 `[a~b]`·`[a-b]`도 찾고 `parseLessonTimestampRange`가 끝이 시작 이하인 글자는 꾸미지 않는다. decoration은 `data-lesson-seconds`(시작)와 `data-lesson-end-seconds`를 붙이고, 누르면 녹음이 시작에서 재생된다(`RecordingDock`의 "12:34~13:10 구간"). `InstructorLessonPanel`의 "구간 찍기"(⌥R, `KeyR`)는 첫 누름에 시작을 기억하고(타이머가 멈춰 있으면 시작) 두 번째에 `[시작~끝]`을 넣으며, 초기화·취소로 버린다.
- `db:check`: `scripts/migration-check/timestamp-ranges.mjs`(0040→0041)가 채워진 DB에서 행·trigger 보존, 기존 끝이 NULL인지, 이전 코드 INSERT/UPDATE, 구간 CHECK 거부, FK를 검사한다.
- 검증: `src/lib/community-mixset-media.test.ts`·`src/components/lesson/lesson-timestamps.test.ts`(구간 읽기), `src/test/student-action-boundary.integration.ts`(피드백 구간 저장·거부·끝 CAS), `src/test/document-workflow.integration.ts`(댓글 구간 저장·재전송·거부), `src/test/portal-assignments.integration.tsx`·`src/test/portal-media-community.integration.tsx`(고치기 기준값의 끝).

## 남은 흐름 보완(2026-11-25)

- 채널 옮기기(`movePostToChannel`): 작성자·관리자, 휴지통이 아닌 GENERAL 글, 존재하는 채널만. `version = base` 조건부 UPDATE로 `category`를 바꾸고 같은 batch에서 revision을 남긴다. 게시물 공동 편집 room은 닫지 않는다(본문이 같으므로 열린 수정 화면의 저장이 옮긴 채널을 그대로 쓴다). 저장·복원 요청 hash(`POST_REQUEST_HASH_VERSION` 4)는 채널을 포함하고, 이전 판 복원은 지금 채널을 유지한다.
- 가이드 휴지통(`0039`): `guide_pages.deleted_at`·`deleted_by_id`(profiles SET NULL). 삭제는 room을 보존한 채 닫고(`keep=true`), 휴지통 페이지는 공동 편집 토큰이 `TRASHED`로 거부해 열린 편집기는 휴지통 상태를 보인다. 되살리면 같은 room으로 다시 붙는다. 영구 삭제는 휴지통에서만, 질문 위치·이미지 연결을 같은 batch에서 먼저 끊고 room을 버린다(`keep=false`).
- 가이드 이력(`0039`): `guide_page_revisions`(page cascade, actor SET NULL, reason EDIT·RESTORE). 저장은 같은 편집자의 10분 안 판을 묶는다(`GUIDE_REVISION_COALESCE_SECONDS`).
- 가이드 되돌리기(`0040`): `guide_pages.collab_lifecycle`(NOT NULL 기본 0)이 room 세대다. 되돌리기는 노트·게시물과 같이 `beginCollabRestore` → 원자 DB 복원(`collab_lifecycle = version + 1`) → `applyCollabRestore`로 열린 편집기에 한 편집으로 넣고, 실패하면 `abortCollabRestore`한다. 저장 표지가 다르면(`prepared.clean` 아님) 직전 복원판의 번호·세대와 room 세대가 같고 제목·문단 ID를 포함한 본문까지 같은 경우에만 되돌린다. 가이드 편집기는 저장마다 같은 sync 구간에서 읽은 세대(`COLLAB_EPOCH_FIELD`)를 보내고, `updateGuidePageRecord`는 `AND collab_lifecycle = ?`로 옛 세대 저장을 `collabStale`로 거절한다. 토큰 route의 `repairRoom`이 세대가 뒤처진 가이드 room을 D1 본문으로 맞춘다. 가이드 편집기도 `reportSaved`·`reportSavedUpto`로 저장 완료를 room에 알린다.
- Q&A 고치기(`0039`): `qna_replies` 행은 trigger로 바꿀 수 없으므로 고친 본문은 `qna_reply_revisions`(reply cascade, editor SET NULL, `(reply_id, edit_number)` unique)에 쌓고 화면은 마지막 판을 보인다. `editQnaReply`는 작성자 본인·휴지통 아닌 질문만, `expectedHtml`이 지금 본문과 같을 때만 다음 번호를 INSERT하고, 다르면 지금 본문을 돌려준다. 작성본은 room `draft:qna-reply-edit:<본인>:<답글>`(meta `baseHtml`)에 둔다.
- 디깅 되돌리기: 삭제한 행을 클라이언트가 잠시 들고 있다가 "되돌리기"면 같은 id로 다시 INSERT한다(트랙은 학생 본인만, 플레이리스트와 아티스트·레이블은 학생·관리자). 트랙은 학생과 삭제 원본을 묶은 서버 서명(30분 유효)을 확인해 남아 있는 칸의 옛 선택값도 복원하고, 빠진 칸의 수를 알린다.
- 그룹 해제(`0039`): `lesson_groups.dissolved_at`. 쓰이는(휴지통이 아닌) 그룹 노트가 없으면 멤버 행을 지우고, 휴지통 그룹 노트가 남아 있으면 행을 지우지 않고 `dissolved_at`만 채운다(노트가 없으면 그대로 행을 지운다). 해제한 그룹은 목록·선택지·캘린더 동기화에서 빠지고, 휴지통 노트는 관리자 그룹 휴지통에서 30일 보존 기간 동안 본다. 마지막 휴지통 노트를 영구 삭제하면 `deleteDissolvedLessonGroupIfEmpty`가 그룹 행을 지운다.
- `db:check`: `scripts/migration-check/remaining-flows.mjs`(0038→0039)·`guide-collab-lifecycle.mjs`(0039→0040)가 채워진 DB에서 행 보존·기본값·이전 코드 INSERT/UPDATE·CHECK·FK를 검사한다.

## 과제 완료·디깅 메뉴·디깅 피드백(2026-11-23)

- 데이터(`0038_flow_gaps`): `assignment_tasks.closed_at`·`feedbacks.updated_at`·`comments.updated_at`(nullable) 칸 추가, `assignment_occurrence_skips`(`recurrence_id` FK cascade·`occurrence_date` 복합 기본키, 날짜 길이 CHECK), `digging_feedbacks`(`student_id` FK cascade·`dug_on` 복합 기본키, `body` trim 1~2,000 CHECK, `created_at`·`updated_at`), `digging_playlists.dug_on`(NOT NULL, 기본값 `strftime('%Y-%m-%d', 'now', '+9 hours')`로 이전 코드 INSERT 호환, 길이 CHECK). `dug_on`은 NOT NULL 칸이라 `PRAGMA defer_foreign_keys`로 표를 재구성하며 `strftime('%Y-%m-%d', created_at, 'unixepoch', '+9 hours')`로 채우고 unique index를 다시 만든다. `db:check`(`scripts/migration-check/flow-gaps.mjs`)가 채워진 0037 DB에서 행 보존·KST 채우기·index·CHECK·FK·skip cascade를 검사한다.
- 과제 완료: `closeAssignmentTask`·`reopenAssignmentTask`(`src/lib/actions/assignmentTasks.ts`)는 `requireStudentTarget` 뒤 제출 없는 과제만 한 UPDATE로 바꾸고 version을 올린다(같은 상태면 성공). `submitAssignmentTask`의 INSERT 조건에 `closed_at IS NULL`이 있고, 규칙 수정·멈춤이 지우는 "마감 전 미제출 회차"는 완료한 회차를 빼 둔다. 관리자 열린 과제 목록과 통합 일정(`unified-items-store.ts`)은 완료한 과제를 읽지 않는다.
- 회차 삭제: `deleteAssignmentTask`는 회차면 DELETE → sentinel → skip INSERT(그 학생의 규칙일 때만)를 한 batch로 쓰고, `ensureRecurringAssignmentTasks`는 skip 날짜를 이미 있는 회차처럼 다루며 INSERT 자체도 `NOT EXISTS (skip)`로 막는다.
- 디깅 피드백: `src/lib/actions/digging-feedback.ts`. 디깅한 날은 트랙·플레이리스트·아티스트 및 레이블·피드백 네 표를 `UNION ALL` 후 학생·날짜로 묶고 피드백을 LEFT JOIN한다(학생 id는 `json_each(?)` 하나로 bind). 관리자 화면은 피드백 전인 날을 먼저 담아 200줄 제한에 잘리지 않게 한다. `saveDiggingFeedback`은 `expectedUpdatedAt`이 없으면 `INSERT … ON CONFLICT DO NOTHING`, 있으면 `updated_at` 비교 UPDATE(같은 초에도 커지게)이고, 새로 남길 때만 `diggingFeedbackAdded` 푸시(`/dashboard/student/digging#digging-day-<날짜>`)를 보낸다. 화면은 `DiggingFeedbackPanel`(관리자 학생 상세 디깅 탭, `useFormDraft` 기기 초안·이탈 보호)과 `DiggingFeedbackList`(학생 디깅 화면). 계정·학생 삭제는 `digging_feedbacks`를 지운다.
- 메뉴: `ADMIN_DIGGING_HREF`(`/dashboard/admin/digging`)를 과제 다음에 두고, 학생 필터 기억 cookie `portal-admin-digging-student`를 더했다.
- 감사 보완: `updateDiggingColumn`(이름·선택지, 유형 고정)·`moveDiggingColumn`(본인 컬럼을 0부터 다시 매겨 한 batch), `updateComment`(작성자 본인, 본 HTML과 같을 때만, `updated_at`), `updateFeedback`이 `updated_at`을 남겨 학생 타임라인에 "수정됨", 수강 종료 학생 보기 `digging` 탭(`readDigging`, 컬럼 seed 없음), 전체 노트의 학생 휴지통 링크.

## 노트 열람(2026-11-27, FR-048)

- 데이터(`0044_note_views`): `note_views`(`note_id`·`student_id` 복합 기본키, `last_viewed_at`), 두 FK 모두 `ON DELETE CASCADE`, index `note_views_student_idx`. 노트 영구 삭제는 cascade로, 계정 삭제(`account-privacy-atomic.ts`)는 명시적 `DELETE FROM note_views WHERE student_id = ?`로 지운다. 학생 삭제 조건(`STUDENT_DELETION_RECORD_COLUMNS`)에 기록 칸으로 넣었다. `db:check`(`scripts/migration-check/note-views.mjs`)가 채워진 0043 DB에서 upgrade·기존 행 보존·FK·index 사용·마지막 시각 갱신·노트 삭제 cascade를 검사한다.
- 기록(`recordNoteView`, `src/lib/actions/noteViews.ts`): 학생 세션만, `INSERT … SELECT FROM private_notes WHERE id = ? AND deleted_at IS NULL AND (개인: group_id IS NULL AND student_id = 학생 | 그룹: 지금 lesson_group_members 멤버) ON CONFLICT DO UPDATE … WHERE last_viewed_at <= 새 시각 - 60` 한 문장이다. 노트 문서 페이지(편집·읽기 전용 둘 다)는 학생 세션에서 `NoteViewRecorder`(그린 뒤 effect, prefetch로는 남지 않음)를, 캘린더 패널 `UnifiedNoteDetail`은 노트를 불러온 뒤 학생 viewer일 때 같은 action을 부른다. 실패는 무시한다.
- 조회: `getNoteViews(noteIds, studentId?)`(관리자 전용, 노트 id는 `json_each(?)` 하나로 bind)가 노트마다 학생별 마지막 열람을 최근 순으로 준다. 기록과 같은 조건(개인 노트는 그 학생, 그룹 노트는 지금 멤버)으로 걸러 그룹에서 빠진 학생의 예전 기록은 숨긴다. 학생 상세 노트에서는 SQL로 해당 학생의 기록만 가져온다. 노트 문서는 수업 도구의 멤버(개인 노트는 그 학생, 그룹 노트는 지금 멤버)마다 `NoteDocEditor.studentViews` → `renderExtraProperties`의 "학생 열람" 속성으로, 전체 노트 표는 `AllNotesTableRow.viewedLabel`(가장 최근), 학생 상세 노트는 `NotesDatabaseRow.viewedLabel`(그 학생, 관리자 페이지만 채우고 학생 화면은 undefined라 칸이 없다)로 보인다. 글자는 `formatNoteViewed`(하루 안 상대 시각, 그 뒤 `formatRecordTime`).
- 검증: `src/test/student-action-boundary.integration.ts`(기록 조건·1분 갱신·관리자 전용, 실제 D1), `src/test/document-form-shortcut.integration.tsx`(패널 기록 호출), `src/lib/account-privacy-atomic.test.ts`(계정 삭제), `scripts/migration-check/note-views.mjs`.

## 게시물 읽음(2026-11-23)

- 데이터(`0034_post_reads`): `post_reads`(`post_id`·`student_id` 복합 기본키, `first_read_at`), 두 FK 모두 `ON DELETE CASCADE`, index `post_reads_student_idx`. 게시물 영구 삭제는 cascade로, 계정 삭제(`account-privacy-atomic.ts`)는 명시적 `DELETE FROM post_reads WHERE student_id = ?`로 지운다. `db:check`(`scripts/migration-check/post-reads.mjs`)가 채워진 0033 DB에서 upgrade·기존 행 보존·FK·index 사용·처음 시각 유지·게시물 삭제 cascade를 검사한다.
- 기록(`recordPostRead`, `src/lib/actions/postReads.ts`): 학생 세션만, `INSERT OR IGNORE … SELECT FROM posts WHERE id = ? AND deleted_at IS NULL AND author_id <> 학생` 한 문장이라 글쓴이·휴지통·없는 글은 남지 않고 처음 시각이 유지된다. `PostDetailClient`가 학생이 남의 글을 열 때 effect로 한 번 부르고 실패는 무시한다.
- 조회: `getPostReadSummary`(관리자 전용)는 수강 중인 학생(`role = student`, `account_status = ACTIVE`, 글쓴이 제외)을 읽은 학생(처음 읽은 순)과 안 읽은 학생(이름순)으로 나눈다. 안 읽은 학생에서는 가입 전(`password_hash`가 가입 링크 hash) 학생을 뺀다(`storedCredentialState`·학생 삭제 조건과 같은 기준). 학생 삭제 조건(`STUDENT_DELETION_RECORD_COLUMNS`)에는 `post_reads.student_id`를 기록 칸으로 넣었다(로그인한 학생만 남기므로 가입 전 학생에게는 생기지 않는다). 목록·검색의 `readCount`는 관리자 세션에서만 `postReadCountSql()`(바깥 `"posts"."id"`를 문자 그대로 쓴 상관 subquery)이고 학생 세션은 `NULL`이다. `communityRowMeta`가 숫자일 때만 "읽음 N"을 붙인다.
- 화면: `src/components/community/PostReaders.tsx`의 `PostReadersToggle`(머리 줄 "읽음 N/M", `aria-expanded`·`aria-controls`)과 `PostReadersPanel`(기본 접힘). 캔버스 `PostReaders`.
- 검증: `src/test/student-action-boundary.integration.ts`(기록 조건·관리자 전용·목록/검색 수·수강 종료 제외, 실제 D1), `src/test/portal-media-community.integration.tsx`(학생 기록 호출·글쓴이/관리자 미기록·토글), `src/lib/account-privacy-atomic.test.ts`(계정 삭제).

## 알림 보내기·다시 알리기(2026-11-23)

- 데이터(`0037_push_notices`): `push_notices`(`id`, `author_id` FK cascade, `request_id` unique, `body` CHECK `length(trim(body)) BETWEEN 1 AND 120`, `created_at`, `last_reminded_at`, index `push_notices_created_idx`), `push_notice_recipients`(`notice_id`·`student_id` 복합 기본키, 두 FK cascade, `read_at`, index `push_notice_recipients_student_idx`), `post_reminders`(`post_id` 기본키·FK cascade, `last_reminded_at`). `db:check`(`scripts/migration-check/push-notices.mjs`)가 채워진 0036 DB에서 upgrade·기존 행 보존·FK·index 사용·request_id 멱등·CHECK·cascade를 검사한다.
- 보내기(`sendPushNotice`, `src/lib/actions/pushNotices.ts`): `requireAdmin` 뒤 본문을 정리(CRLF→LF, 빈 줄 셋 이상→둘, trim)해 1~120자를 확인하고 `INSERT OR IGNORE`(request_id = operationId)로 한 줄만 만든다. 받는 줄이 이미 있으면 그대로 돌려주고(재전송) 다시 보내지 않는다. 저장된 본문이나 받는 사람이 이번 요청과 다르면 `alreadySent`로 거절하고, 화면은 내용을 남긴 채 다음 누름을 새 operationId로 보낸다. 받는 줄은 `INSERT OR IGNORE … SELECT FROM profiles WHERE 수강 중·가입함 [AND id IN (고른 학생, 90개씩)]`이라 고른 id 중 받을 수 없는 계정은 빠진다. 아무도 없으면 알림을 지우고 실패를 돌려준다. 발송은 `notifyPush({kind:"profiles"}, pushMessages.pushNotice, {excludeProfileId: 관리자})`(tag `notice:<id>`, url `/dashboard/student?section=today&notice=<id>`).
- 세는 학생·알림 꺼짐: `src/lib/push-notice-audience.ts`의 `activeSignedUpStudent`(role student·ACTIVE·가입 링크 hash 아님, 게시물 읽음과 같은 기준)와 `findPushOffStudentIds`(구독 없음 또는 `push_muted_categories`에 `announcement`). 목록·읽음 요약은 받은 줄 중 지금 세는 학생만 센다.
- 읽음: `markPushNoticeRead`는 학생 세션의 본인 줄만 `read_at IS NULL`일 때 바꾼다(처음 시각 유지, 받지 않은 알림·관리자는 변화 없음). 학생 홈(`src/app/(app)/dashboard/student/page.tsx`)은 `getMyUnreadPushNotices`(최신 10개)를 함께 읽고 `?notice=`를 `PushNoticeCards`에 넘긴다. 카드는 그 알림을 읽음으로 남기고 "확인됨"을 2.5초 보인 뒤 걷으며 주소의 notice를 `replaceState`로 지운다.
- 다시 알리기: `remindPushNotice`는 `UPDATE push_notices SET last_reminded_at = now WHERE id = ? AND (last_reminded_at IS NULL OR last_reminded_at <= now - 600) RETURNING`이 한 줄을 돌려줄 때만 안 읽은 수강 중 학생에게 같은 tag로 보낸다(서비스 워커 `renotify`로 다시 울림). `remindPostUnread`(`src/lib/actions/postReads.ts`)는 공지 게시판의 휴지통에 없는 글만, `post_reminders` upsert(`ON CONFLICT DO UPDATE WHERE last_reminded_at <= now - 600 RETURNING`)로 같은 10분 간격을 지키고 `announcementReminder`(tag `announcement:<postId>`)를 보낸다. `getPostReadSummary`는 `unread[].pushOff`·`canRemind`·`lastRemindedAt`을 더해 돌려준다.
- 화면: 공지 탭 머리의 "알림 보내기"와 좁은 화면 위쪽 막대 종 버튼(`CommunityClient`, 관리자·공지 탭·검색 아닐 때), `PushNoticeComposer`(Dialog, 좁은 화면은 시트), `AnnouncementList`가 고정 공지 아래 게시물과 알림(`PushNoticeRow`)을 최신순으로 섞는다(게시물을 더 읽을 수 있으면 읽은 게시물보다 오래된 알림은 뒤 페이지 때 보인다). 읽음 칸은 `PostReaders.tsx`의 `ReadersPanel`을 게시물·알림이 함께 쓰고, 다시 알리기는 `RemindUnreadButton`(보낸 뒤 10분 동안 "다시 알림 보냄 · HH:mm"). 캔버스 `PushNotices`.
- 삭제: 계정 삭제(`account-privacy-atomic.ts`)는 `push_notice_recipients`(학생)와 `push_notices`(보낸 관리자)를 명시적으로 지우고, 학생 삭제 조건(`STUDENT_DELETION_RECORD_COLUMNS`)에 두 칸을 기록 칸으로 넣었다.
- 검증: `src/test/push-notices.integration.ts`(관리자 전용·받는 사람·멱등·고르기·읽음·알림 꺼짐·다시 알리기 간격·지우기·공지 다시 알리기, 실제 D1), `src/test/portal-media-community.integration.tsx`(읽음 칸의 알림 꺼짐·다시 알리기, 학생 카드 확인·`?notice=`), `src/lib/account-privacy-atomic.test.ts`(계정 삭제).

## 관리자 과제·만들기 진입(2026-11-23)

- 화면: `/dashboard/admin/assignments`(`getAdminAssignmentsOverview`, `src/lib/actions/admin-assignments.ts`)는 `requireAdmin` 뒤 수강 중인 학생(앞 90명, D1 bind 한도)마다 정기 과제 회차를 만들고 피드백 대기·안 낸 과제(최대 200)·최근 30일 동안 확인하거나 피드백을 작성·수정한 제출(마지막 확인·피드백 순, 최대 30)을 읽는다. 학생 필터는 수강 중인 학생 id만 받는다. 마감 표시는 KST 날짜(`toKstDateInputValue`)로 비교한다.
- 대상 고르기: `/dashboard/admin/notes/new`·`/dashboard/admin/assignments/new`(`CreateTargetPicker`, `buildCreateStudentTargets`). 주소는 `src/lib/admin-create-links.ts`의 `buildAdminNoteComposeHref`·`buildAdminAssignmentComposeHref`(학생 상세 과제 탭 `?compose=task&returnTo=`)다. 과제 탭은 `compose`로 폼을 펼친 뒤 `replaceState`로 `compose`·`returnTo`를 지우고, 저장·닫기 때만 `returnTo`로 돌아간다(그 뒤 다시 연 폼은 과제 탭에 머문다).
- 필터 기억: `src/lib/admin-list-filter-memory.ts`. `NotesStudentFilter`(`remember`)가 고를 때와 그려질 때 cookie(학생 id 또는 빈 값, 180일, `SameSite=Lax`)를 쓰고, 전체 노트·과제 page는 주소에 `student`가 없을 때만 읽는다(`resolveRememberedStudent`). 서버가 수강 중인 학생과 다시 맞춘다.
- Q&A 학생 필터: `/dashboard/qna`(관리자)가 받은 질문의 학생으로 선택지를 만들고 `qnaStudent`가 그중 하나일 때만 거른다. `buildQnaListHref`·`buildQnaStudentHref`가 상태·검색·복귀와 함께 주소에 싣는다.
- 일정 "전체 학생"의 더 보기 "새 노트"는 `ADMIN_NOTE_PICKER_HREF?returnTo=<일정>`. 대상 고르기 두 화면의 뒤로 이름은 `resolveNoteParent(returnTo).backLabel`.
- 머리: `StudentDetailHead`를 학생 상세와 노트 탭이 함께 쓴다. 그룹 이름 표시는 `formatGroupLabel`(끝이 "그룹"이면 덧붙이지 않음). 검증: `src/test/admin-assignments.integration.ts`(실제 D1), `navigation.test.ts`, `StudentManagementSection.test.ts`.

## 실시간 연결 반응 속도(2026-11-23)

- 첫 연결: `useCollabDocument`가 기기 보관본(IndexedDB)을 여는 동안 토큰 요청을 함께 시작해 provider에 넘긴다(`initialToken`, 첫 연결에만). 토큰 요청은 10초 상한(`requestCollabToken`, AbortController)이고, 60초 renew 요청은 `{renew:true}`를 실어 token route가 room 점검(`repairRoom`)을 건너뛴다.
- 죽은 연결 감지: hello가 10초 안에 오지 않거나, 보낸 update의 ack가 8초 넘게 멈추면(2초마다 확인) 그 소켓을 1006으로 처리하고 다시 붙는다. 보내지 못한 입력은 다음 연결이 다시 보낸다. 재연결 backoff에는 ±20% jitter를 둔다.
- 전송: 이 기기 입력은 40ms 묶어 `Y.mergeUpdates` 한 메시지로 보낸다(보낼 것 확인·ack 대기·저장 표지 전에는 바로 보낸다). awareness는 100ms로 줄여 보내고 제거는 바로 보낸다. 오프라인 뒤 staging 합치기는 room이 이미 가진 부분을 빼고(받은 room state vector 기준) 차이만 보낸다.
- `too-large`는 3초 뒤 한 번만 다시 시도한다(줄인 뒤 바로 이어지게). 동기화되면 다시 한 번 허용한다.
- 상태 줄: 보낸 입력이 1초 넘게 확인되지 않으면 "동기화 중", 실시간 연결 중 버전 저장 대기는 "보관됨 · 버전은 잠시 뒤 저장됩니다", 저장 뒤에는 "버전 저장 HH:MM · 실시간 연결됨"(혼자 모드는 "저장됨 · HH:MM")을 보인다(`describeCollabStatus`).
- 자동 저장 담당 탭은 실패·보류한 스냅샷이 있을 때만 입력마다 스냅샷을 다시 만든다(긴 노트에서 다른 사람 입력마다 HTML 변환을 하지 않게). 읽기 전용 실시간 보기는 내용과 "마지막 변경 시각"을 300ms에 한 번만 갱신한다.
- 기기 보관 정리: 문서를 열 때 `portal-collab-opened:v1:<owner>`에 연 시각을, 닫을 때 room과 모두 맞추고 보낼 것·남은 재적용이 없었는지(clean)를 남긴다. 다른 문서를 열 때 30일 넘게 열지 않은 clean 문서의 IndexedDB(문서 DB 먼저, 성공하면 확인본)·색인·세대 기록을 지운다. 보낼 것이 남았던 문서와 지금 연 문서는 남기며 계정 정리는 이 기록도 지운다. 반영하지 못한 이 기기 입력을 보관함에도 남기지 못하면(저장 공간 부족) "lost" 안내로 직접 복사하라고 알린다.
- 검증: `src/lib/collab/client/provider.test.ts`(묶어 보내기, hello·ack 감시 재연결, refresh 재연결), `collab-status.test.ts`, `local-store.test.ts`(오래된 보관본 정리), `collab-boundary.test.ts`(압축 기준).

## 노트 읽기 전용·버전 편집자(2026-11-23)

- 데이터(`0036_note_read_only`): `private_notes.student_read_only INTEGER NOT NULL DEFAULT 0`, `private_note_revisions.contributor_ids TEXT`(JSON 배열, nullable). 기존 행은 함께 쓰기(0)·null. `db:check`(`scripts/migration-check/note-read-only.mjs`)가 채워진 0035 DB upgrade와 다른 표·trigger·행 보존을 본다.
- 규칙(`note-access-rules.ts`): 플래그가 켜지면 관리자·작성자 본인이 아닌 학생은 `resolveNoteAccess`가 "read", `canManageNoteLifecycle`이 false다. 원자 쓰기의 `noteWriteAccessSql`은 비관리자 조건에 `(student_read_only = 0 OR author_id = ?)`를 붙여 편집·휴지통 이동·복원을 같은 batch 안에서 다시 거절한다. 캘린더(`getCalendarItemEditing`, 항목 metadata `studentReadOnly`)는 끌지 못하게 하고, 가이드 인용 대상 목록은 학생에게 그 노트를 빼며, 공동 편집 토큰은 read를 준다.
- 바꾸기(`setNoteStudentReadOnly`, `src/lib/actions/noteStudentAccess.ts`): 관리자 전용, 휴지통이 아닌 관리자 작성 노트만(`canToggleStudentReadOnly`). 켜면 room `POST /downgrade`로 그 학생(그룹은 멤버) 쓰기 연결을 읽기로 내리고(`RoomCore.downgradeUsers`, 토큰 renew 강등과 같은 처리) 저장 담당 자격을 거두며, 내린 시각을 room(`room_blob` `downgradedAt`, lease 두 배 동안)에 남겨 그 전에 발급된 쓰기 토큰으로 늦게 붙거나 renew해도 읽기로 받는다(토큰 발급 시각 `i` 비교). 끄면 room `POST /refresh`가 그 사용자 연결에 `{t:"refresh"}`를 보내고, 클라이언트는 바로 새 토큰을 받아(쓰기면 다시 연결) 학생 읽기 화면이 `router.refresh()`로 편집 화면으로 바뀐다. 다시 열지 않아도 된다(2026-11-23). 화면은 `InstructorLessonPanel`의 `NoteStudentAccessControl`(radio 두 개, 즉시 저장), 학생 쪽은 `LiveNoteArticle`, 그룹 안내 줄은 `groupNoteShareLine(..., { studentReadOnly })`.
- 버전 편집자: `RoomCore`가 쓰기 소켓의 update로 문서가 바뀔 때 연결 토큰의 `userId`를 처음 바꾼 순서로 기록하고(DO `room_blob` `contributors`), 받아들인 저장("saved" 표지가 room 상태와 같을 때)과 reset에서 비운다. 사람마다 바꾼 Yjs clock(client별 최대 clock)을 함께 남기고, 저장 담당은 저장이 받아들여지면 그 스냅샷을 만든 순간의 state vector를 `{t:"saved-upto"}`로 보낸다. room은 그 지점까지의 편집만 한 사람을 목록에서 빼므로 계속 함께 쓰는 중에도 다음 버전 편집자가 쌓이지 않는다. 편집인지는 적용한 transaction의 바뀐 type·key로 판단해 내부 meta 칸(`savedHash`·`headVersion`·`operationId`·`seeded`·`lifecycle`·`*@v`)만 바꾼 update는 세지 않는다. 지우기는 state vector에 드러나지 않으므로 지운 사람은 saved-upto로 빼지 않고 room 상태와 같은 저장에서만 뺀다(2026-11-23). 학생 편집을 다시 열면(`/refresh`) 그 사용자의 막은 시각도 지운다. 노트 저장 action은 공동 편집 저장이면 `GET /contributors`를 읽어 지금 그 노트를 볼 수 있는 사람만 남겨 `contributor_ids`에 넣는다(읽지 못하거나 binding이 없으면 null, 저장은 막지 않음). 버전 영수증 trigger가 `actor_id`를 작업 영수증 actor와 맞추므로 `actor_id`는 저장한 사람 그대로이고 이력 조회(`getPrivateNoteHistory`)가 표시 이름만 편집자로 바꾼다. 받아들이지 않은 저장 사이의 편집자는 다음 버전에도 이어 남아 과소 기록은 없다. clock이 없는 이전 형식 기록은 saved-upto로 빼지 않는다.
- 검증: `src/lib/collab/collab-boundary.test.ts`(read 토큰, contributors 기록·비우기·휴면 복귀, downgrade, saved-upto 부분 비우기·meta 제외, 막기 전 토큰 읽기 처리, refresh 대상, attachment presence 복원), `src/lib/calendar-interaction.test.ts`, `src/lib/lesson-group-rules.test.ts`, `src/test/note-read-only.integration.ts`(실제 D1: 기본 함께 쓰기, 관리자만 바꿈, 학생 저장·원자 쓰기 거절, 그룹 멤버 읽기, 학생 작성 노트 거절, 이력 이름).

## 과제 글 계정 임시 저장(2026-11-23)

- 범위: 과제 글·링크 제출(`TaskSubmitForm`, key `task-submission:<과제>`), 믹스셋 분석(`MixAnalysisWriteForm`, `analysis:<과제>`), 자유 제출(`FreeSubmissionForm`, `free-submission:<제출|new>`). 이 기기 초안(`useFormDraft`)·`useStaleDraftDrop`·이탈 보호는 그대로 두고 계정 사본을 그 위에 얹는다. 캔버스 `CowriteDrafts`.
- 데이터(`0035_assignment_drafts`): `assignment_drafts`(`owner_id`·`draft_key` 복합 기본키, `task_id` nullable, `payload_json`, `version`, `updated_at`), `owner_id`→profiles·`task_id`→assignment_tasks 모두 `ON DELETE CASCADE`, index `assignment_drafts_owner_task_idx(owner_id, task_id)`. 계정 삭제(`account-privacy-atomic.ts`)는 명시적 `DELETE FROM assignment_drafts WHERE owner_id = ?`, 학생 삭제 조건(`STUDENT_DELETION_RECORD_COLUMNS`)에 `assignment_drafts.owner_id`를 기록 칸으로 넣었다(로그인한 학생만 쓰므로 가입 전 학생에게는 없다). `db:check`(`scripts/migration-check/assignment-drafts.mjs`)가 채워진 0034 DB upgrade·기존 행 보존·FK·index 사용·INSERT 충돌 무시·version compare-and-set·과제 삭제 cascade를 검사한다.
- server action(`src/lib/actions/assignmentDrafts.ts`): `getMyAssignmentDraft`·`saveMyAssignmentDraft(key, payloadJson, baseVersion|null)`·`discardMyAssignmentDraft(key, baseVersion)`. owner는 언제나 세션 학생(`requireAuth`가 수강 종료 계정을 막는다)이고 관리자는 `{ok:false}`·`denied`다. key는 세 모양만(`src/lib/assignment-drafts.ts`), 내용은 JSON object·200KB까지. 처음 저장은 `INSERT … SELECT … WHERE EXISTS(본인 과제 | 본인 자유 제출) ON CONFLICT DO NOTHING RETURNING`이라 소유 확인과 쓰기가 한 문장이다. 처음 저장할 때마다 52비트 난수로 시작 version을 새로 정한다. 이후 저장·삭제는 `version` 조건이며 맞지 않으면 지금 사본(없으면 null)을 돌려준다.
- 제출 정리(`src/lib/assignment-draft-store.ts`): 과제 제출(같은 내용 재전송 포함)·제출 수정·자유 제출·자유 제출 수정이 성공하면 해당 key에서 편집기가 채택한 version이나 보낸 내용이 일치하는 사본만 지운다. 자유 제출을 삭제하면 그 수정 초안도 지운다. 정리가 실패해도 제출은 유지한다. 학생 과제 목록은 `GROUP BY task_id`의 `max(updated_at)`을 한 번 읽어 제출 시각(`updated_at ?? submitted_at`)보다 새 사본만 `draftSavedAt`으로 붙인다. 관리자 목록에는 없다.
- 클라이언트(`src/lib/hooks/useAccountDraftSync.ts`): 이 기기 초안이 읽힌 뒤 계정 사본을 한 번 읽고, 그 뒤 입력이 1.5초 쉬면(blur·pagehide·숨김은 바로) 그 화면이 채택한 version 기준으로 올린다. localStorage marker `portal:assignmentDraftSync:<owner>:<key>`(마지막으로 계정과 맞춘 내용 서명·version·고르지 않은 쪽 보관본)로 "이 기기에 올리지 않은 입력"을 판단한다. 로그아웃·계정 삭제 정리(`local-owner-keys.ts`·`local-document-drafts.ts`)가 이 key도 지운다.
  - 제출 시각 이전의 사본은 제출과 내용이 같으면 그 version만 다음 저장에 쓰고, 내용이 다르면 선택할 수 있게 남긴다. 이 기기 값이 없거나 marker와 같으면(올리지 않은 입력 없음) 계정 사본을 조용히 적용하고 "다른 기기에서 쓴 내용을 불러왔습니다 · HH:mm"를 보인다. marker version이 계정 version과 같으면 이 기기 입력을 그대로 올린다. 그 밖에 내용이 다르면 고르기 전까지 올리지 않고 `AccountDraftNotice`의 고르는 줄(`role="status"`, 약 40자 미리보기)을 보인다.
  - 고르지 않은 쪽은 `useFormDraft` 복구본 목록에 남기지 않는다(복원한 초안은 이전 shadow 복구 key를 물려받아 다음 저장 때 지우므로 보존이 보장되지 않는다). 대신 marker에 보관하지 못하면 전환을 멈춘다. 보관에 성공하면 "고르지 않은 … 내용을 이 기기에 보관했습니다" 줄에서 [되살리기](두 쪽을 바꾼다)·[버리기]를 준다. 이 기기·이 계정에만 있고 로그아웃하면 지워진다.
  - 동기화된 사본이 계정에서 사라졌으면(다른 기기에서 제출) 이 기기 초안도 지우고 기존 "다른 곳에서 제출" 안내를 보인다. 제출 중에는 올리기를 멈추고, 성공하면 동기화를 끝낸다(새 자유 제출은 다음 글을 위해 이어 간다). 상태 줄은 `DraftStatus`의 `account` prop이다.
- 검증: `src/test/student-action-boundary.integration.ts`(본인만·다른 학생/관리자 거부·남의 과제 거부·수강 종료 거부·잘못된 key/내용·CAS 충돌·제출/수정/자유 제출 삭제·목록 시각 본인만, 실제 D1), `src/test/portal-assignments.integration.tsx`(목록 줄·조용한 불러오기와 올리기·고르는 줄 두 경로와 보관본 되살리기), `src/lib/account-privacy-atomic.test.ts`(계정 삭제).
- 남은 한계: 다른 기기에서 제출해 사본이 지워진 사이 이 기기에서 계속 쓰면 새 사본이 다시 생긴다(제출보다 새것이라 "고치는 중"으로 보인다). 실제 브라우저·여러 기기 동시 입력은 자동 테스트 밖이다.

## 화면 미리 받기(2026-12-29)

- 배경: 운영 요청은 국내에서도 먼 접속 지점(LAX)을 거쳐 왕복이 약 0.4초다. 서버 처리는 중앙값 15ms라, 화면마다 누른 뒤 남는 왕복 한 번이 지연의 대부분이었다. Link 기본 미리 받기는 `loading.tsx`까지만 받는다.
- `IntentPrefetch`(`src/components/app-shell/IntentPrefetch.tsx`, 루트 layout)가 `router.prefetch(href, { kind: "full" })`로 내용까지 받는다. 시점은 화면이 자리 잡은 1초 뒤(보이는 메뉴와 목록 맨 위 글 3개, 화면이 열리며 보낸 action이 6초 안에 캐시를 비우면 한 번 더), 마우스가 `data-warm-links` 메뉴 영역에 들어올 때, 모바일 메뉴 서랍을 열 때, 링크 위 60ms 머묾, 터치 30ms(스크롤이면 취소), 키보드 초점이다.
- 대상은 `/dashboard`·`/community` 아래 같은 창 링크다. 학생 홈 구역 이동처럼 서버를 거치지 않는 이동과 `data-progress-skip` 링크는 뺀다. 오프라인·데이터 절약 모드에서는 받지 않는다.
- 받은 내용의 수명은 `next.config.ts`의 `experimental.staleTimes.static = 30`(Next 최솟값)이다. 뼈대도 30초 뒤에는 다시 받는다. server action의 `revalidatePath`와 `router.refresh()`는 수명과 관계없이 캐시를 비운다. 도착 뒤 옛 내용을 갈아 끼우는 방식은 입력 form이 옛 값으로 시작할 수 있어 쓰지 않는다.
- 따라서 page 렌더에 열람·읽음 기록처럼 "실제로 봤다"를 뜻하는 쓰기를 두지 않는다. 그런 기록은 그려진 뒤 client effect에서 남긴다(`NoteViewRecorder`).
- 측정(로컬 Worker, 동적 요청 400ms·정적 150ms 지연): 노트 글·커뮤니티·질문·디깅·홈이 누른 뒤 0.43~0.61초에서 0.015~0.04초로 줄었다.

## 반응 속도 개선(2026-11-23)

- 공개 iCal(바깥 요청): `getStudentRosterStats`·`getConnectedLessonsForStudent`는 `queryConnectedNextEvents`·`queryConnectedLessonsForStudent`에 fetch `null`을 넘겨 DB 일정만 쓴다. 관리자 홈은 `getSubscribedNextLessons`(관리자 전용), 학생 상세 개요는 `getSubscribedLessonsForStudent`(`requireStudentTarget`)를 기다리지 않는 Promise prop으로 넘기고, `AdminPortalClient`(`lateRoster`: 다음 레슨·새로 가까워진 학생의 수업 노트 id)·`OverviewTab`(`subscribedLessons`)이 받은 뒤 합친다. 학생 고르기 등 다른 목록의 다음 레슨은 DB 기준이다.
- ICS 보관: `src/lib/external-calendar-cache.ts`가 구독 id+암호화 주소의 SHA-256 열쇠로 최초 수신부터 10분 보관한다(isolate 메모리 32개 → `caches.default`, 동시 요청 합치기, 실패는 보관 안 함). 관리자가 다시 읽으면 보관본을 건너뛰고 실패 시 기존 표시를 유지한다. `fetchExternalItemsForUser`의 권한 확인 뒤에만 쓴다. Cache API가 없는 환경(로컬·workers.dev 일부)은 메모리만 쓴다.
- 관리자 홈: 처음 구역이 일정일 때만 서버에서 통합 일정을 읽는다. 그 밖에는 `CalendarSection`을 그리지 않고, 일정 구역을 처음 열 때(`ScheduleActivation`) 선택 학생 일정을 한 번 읽는다. 업무함 질문은 `getOpenQnaThreadsForWorkQueue`(OPEN·휴지통 아님·수강 중 학생)다. 동기화 뒤 다시 읽기는 학생 창(`getUnifiedItemsWindowForStudent`) + `replaceUnifiedItemsInRange`다.
- 달력: `FullCalendarGrid`(FullCalendar·plugin·ko locale)를 `UnifiedCalendar`가 `retryableLazy`로 받고 `useIdlePreload`로 미리 받는다. 받는 동안은 기존 빈 판(`period.type === null`)이 자리를 지키고, 실패는 `LazyLoadFailed`다. `initialView`는 붙는 순간의 보기로 고정하고 이후 전환은 api가 맡는다. 관리자 홈도 한가할 때 미리 받는다.
- 학생 홈: 과제 회차 만들기(`getMyAssignmentTasks`) 뒤에만 통합 일정을 읽고, 나머지는 한 `Promise.all`로 함께 읽는다. `loadTasksWithSubmissions`는 과제·제출을 함께 읽고, 통합 일정의 피드백 개수는 과제 조회에 `LEFT JOIN feedbacks … GROUP BY`로 센다.
- `collab-notify-live.ts`가 학생 홈·Q&A의 `CollabNotifyRefresh` 연결 상태(connected·paused)를 모은다. 연결이 유지되면 `RouteAutoRefresh`가 5분(`ROUTE_AUTO_REFRESH_NOTIFY_INTERVAL_MS`)마다 다시 확인한다. 학생별 노트 목록은 `keepPollingInterval`로 30초를 유지해 알림이 없는 멤버십·학생 열람 변경도 반영한다.
- 권한 조회: `requireStudentTarget`·`requireStudentOwnerOrAdmin`의 기본 profile 조회는 React `cache()`로 요청마다 한 번이다. 학생 본인 요청은 같은 요청에서 `resolveSignedInSession`이 확인한 session(WeakMap)일 때만 다시 조회하지 않는다.
- 목록 열: 노트 목록(`getPrivateNotes`·`getStudentGroupNotes`)은 `substr("private_notes"."content_html", 1, 4096)`이고 검색(`fullContent`)일 때만 전체 본문을 읽는다. `getMyAssignments`는 `text_html` 대신 `hasText`(CASE 식)다. 댓글 알림은 `runAfterResponse`로 응답 뒤에 보낸다. 댓글 삭제 거절·게시물 저장·Q&A 상태 변경 뒤의 `router.refresh()`는 action의 `revalidatePath`가 같은 응답에 담으므로 지웠다.
- 새 index·migration은 없다. 검증: `external-calendar-cache.test.ts`, `connected-next-lesson.test.ts`, `collab-notify-live.test.ts`, `auth-guard.test.ts`, `unified-items-store.test.ts`, `src/test/student-archive.integration.ts`(업무함 질문·`hasText`, 실제 D1), `src/test/document-workflow.integration.ts`(노트 목록 미리보기, 실제 D1), `src/test/portal-calendar.integration.tsx`·`src/test/portal-media-community.integration.tsx`(업무함으로 열면 일정 미조회·처음 열 때 한 번·늦은 다음 레슨 합치기, 댓글 삭제 거절 뒤 refresh 없음).

## 노트와 수업 도구의 첫 화면(2026-12-14)

- 학생 목록의 그룹 이름과 노트는 현재 멤버십에 외부 조인해 읽는다. 노트가 없는 그룹도 범위 선택을 유지한다. 관리자 수업 도구의 메모는 대상을 열 때 한 행을 읽고, 잠시 접은 동안에도 이미 연 편집기를 유지한다.
- 편집 가능한 기존 노트는 연결 전 저장 본문에서 최대 4,096자를 읽어 160자 이내의 평문을 보여 준다. 최초 시드는 최신 head와 세대를 계속 확인한다. 편집기는 시드용 확장과 같은 모듈로 로드한다. 커서 이동 중 저장 담당이 바뀌지 않으면 문서 폼의 저장 담당 상태를 갱신하지 않는다.
- 변경 이력은 제목·시각·편집자·복원 정보부터 받고 펼친 버전의 본문만 접근 권한을 다시 확인한 뒤 읽는다. 열린 행은 본문을 재사용하며 통신 오류가 나면 다시 시도할 수 있다. 복원 시점의 권한·기준 버전 확인과 복원 직전 보관 규칙은 같다.

## 왼쪽 아이콘 레일과 오른쪽 수업 도구 접기(2026-12-17)

- 선호 저장(`src/components/app-shell/panel-preferences.ts`, `PanelPreferencesProvider.tsx`): 기기별 1비트 쿠키 `portal-nav-rail`·`portal-tools-fold`(`0`/`1`, `Path=/`, `SameSite=Lax`, HTTPS면 `Secure`, 180일, host-only)를 사용한다. 잘못된 값은 기본값(`false`)으로 처리하고, 쿠키 쓰기가 막히면 같은 탭 메모리로 유지한다. `AppShell` 서버 컴포넌트가 `cookies()`로 읽어 `PanelPreferencesProvider`에 전달하므로 `AppShellSkeleton`·`AppSidebar`·`NoteLoading`·`NoteLessonFrame`이 첫 HTML부터 같은 폭으로 그려진다(새로고침 폭 이동 없음).
- 왼쪽 아이콘 레일(`AppSidebar`·`CreateMenu`·`AccountMenu`·`RailTooltip`·`PanelToggle`): 48rem 이상에서 240px↔64px로 접는다. `PanelToggle`은 같은 DOM 버튼을 유지해 전환 뒤 초점이 벗어나지 않고 `aria-expanded`·`aria-controls`와 `메뉴 접기`/`메뉴 펼치기` 이름을 가진다. 레일 버튼은 44×44 누름 영역, `sr-only` 이름, `body` 포털 툴팁(`RailTooltip`, `Esc`·스크롤·리사이즈 닫기, 터치 무시, 드롭다운 열림 시 숨김), 활성 2px 강조 막대·`useLinkStatus` 회전·업무 건수 숫자·가이드 숨김·승인 전 `inert`를 유지한다. 48rem 미만 서랍은 데스크톱 선호를 바꾸지 않는다.
- 공유 CSS 변수(`src/app/globals.css`, `src/components/player/player.css`, `NoteLessonFrame.tsx`, `InstructorLessonPanel.tsx`): `body:has([data-nav-rail="collapsed"])`가 `--app-sidebar-width`를 `15rem`에서 `4rem`으로 바꾸고, `.mini-player`(48rem 이상)와 `.lesson-live-bar`가 `calc(var(--app-sidebar-width) + env(safe-area-inset-left))`를 함께 참조한다. 노트 녹음 칸은 `--lesson-panel-width`(`0px`/`340px`)로 오른쪽 여백을 맞춘다. `prefers-reduced-motion: reduce`에서는 폭·위치 전환 애니메이션을 끈다.
- 오른쪽 수업 도구 접기(`NoteLessonFrame`·`LessonToolsButton`·`InstructorLessonPanel`·`InstructorMemoEditor`·`lesson-insert.ts`): 1280px 이상에서 0px로 접어도 `<aside>`를 언마운트하지 않고 `hidden`·`inert`로 숨겨 편집기·provider·초안·이탈 보호·타이머·구간·탭·스크롤(`scrollTop`)을 유지한다. 접을 때 패널 안 초점은 노트 머리줄의 `수업 도구` 버튼으로 옮기고, 다시 열면 마지막 유효 컨트롤로 복원한다. 닫혀 있을 때 머리줄 버튼 옆에는 `타이머 실행 중`·`메모 저장 실패` 상태만 표시하고, `lessonTargetEditor`가 `[hidden]`·`[inert]` 안 편집기를 제외해 닫힌 메모로 시점이 들어가거나 공유 노트로 우회되지 않게 막는다. `< xl` 서랍(배경 `inert`·scrim·`Esc`·Tab 순환, 데스크톱 쿠키 불변)과 좁은 화면 하단 라이브 막대(`빠른 도구 접기` 포함)는 유지한다.
- 계약·검증: `scripts/check-ui-contracts.mjs`가 `md:left-60`, `player.css`의 고정 `15rem`, `PanelToggle`·`LessonToolsButton` 접근성 이름 누락을 차단한다. 단위 테스트(`panel-preferences.test.ts`, `mobile-dock-css.test.ts`, `route-skeleton.test.ts`), DOM 통합 테스트(`create-menu.integration.tsx`, `portal-lesson-panes.integration.tsx`), 로컬 wrangler dev 브라우저 QA(1440·1024·768·390, 밝음·어두움, 관리자·학생)로 검증했다. DB 변경은 없다.

## 지난 노트 저장본 (FR-050)

- 인증된 셸 안 `PaneHost`가 보조 한 칸을 탭 메모리에 둔다. `RouteContentSlot`과 주 편집기는 제자리에 유지하고, 좁은 화면에서 주 노트가 가려지면 같은 DOM을 `hidden`·`inert`로 비활성화한다. 주 노트의 제자리 첫 저장은 같은 칸에서 이어지고, 주 노트를 떠나거나 새 노트의 저장 위치를 바꾸면 보조를 닫는다.
- `noteReferences.ts`는 매 요청 관리자 세션과 주 노트 또는 작성 대상의 접근 및 그룹 범위를 확인한다. 개인 노트의 학생 또는 그룹의 현재 수강 중인 멤버로 조회를 제한한다. 목록은 `created_at DESC, id DESC`로 10개씩 읽고, 선택·수동 새로 고침은 접근을 다시 확인한 뒤 D1의 최근 저장 HTML을 반환한다. 휴지통·그룹 참고본·주 노트 자신은 제외한다.
- 저장본에는 `RichTextContent`를 두며 추가 WebSocket 없이 표시한다. 보조 요청은 순번을 확인하고 닫히거나 대체된 응답을 버린다. 새로 고침 또는 10분 이상 백그라운드에 있던 탭으로 돌아오면 보조 action만 다시 실행한다. 같은 노트를 다시 읽는 동안과 통신 오류 때는 직전 저장본을 유지하고, 접근이 거절되면 본문을 지운다. 수업 단축키와 노트·메모 편집기 탐색은 주 노트 루트에 한정한다.
- 본문 폭으로 두 칸 여부를 정하고, 메뉴 접기 제안은 같은 셸의 기기별 메뉴 토글에 연결한다. 두 칸이 보일 때 수업 도구는 기존 서랍을 쓰고 빠른 도구 고정 막대는 숨긴다. 분할을 끝내면 기기에 저장돼 있던 수업 도구 모드가 다시 적용된다.

### 작업 탭

- 학생 작업 탭은 `STUDENT_WORK_TABS_ENABLED` 하나로 탭·분할·문서 작업을 함께 켜고 끈다. 값이 없으면 켜짐이고 `0` 또는 `false`면 학생 화면을 기존 경로로 렌더한다. `WORK_*` 스위치는 관리자에게만 적용한다. 하루 메모와 관리자 화면 기능은 `work-tabs-rollout.ts`가 역할로 막아 학생에게 항상 꺼져 있다.
- 역할마다 등록표(`WORK_ROUTE_REGISTRY`, `STUDENT_WORK_ROUTE_REGISTRY`)와 탭 없는 홈(`WORK_HOME`)이 따로다. `workResource`는 역할에 없는 경로에 null을 돌려주므로 등록·새 탭·복원에서 모두 거부된다. 저장한 배치에는 역할을 두고, 계정이나 역할이 다르거나 스위치가 꺼져 있으면 지운다. 역할 칸이 `admin`인 기존 배치는 그대로 읽는다. 학생 홈·캘린더·과제·커리큘럼은 옆 칸이나 새 탭으로 따로 열 수 있는 작업이면서, 같은 탭에서 일반 클릭으로 오갈 때는 한 본문의 구역이다. `navigateWithinPage`가 주소만 바꾸고 호스트가 그 탭의 resource·주소·제목을 옮기며(`moveHomeSection`) 본문 버전은 올리지 않는다. 그 구역이 다른 탭에 열려 있으면 그 탭을 고른다. 감춘 구역은 마운트한 채 `TabSection`으로 숨은 탭처럼 쉬고, 뒤·앞 이동도 같은 규칙을 따른다. `date`·`item`·`task`·`notice` 링크는 서버를 거치되 본문은 유지한다.
- 학생의 추가 문서 토큰은 `isWorkDocumentsEnabled("student")`를 따르고 쓰기 여부는 기존 `authorizeCollabRequest`가 정한다. 새 권한은 없다. 학생 노트 응답에는 수업 도구·학생 열람·지난 노트 칸을 싣지 않는다.
- 열람 기록(`NoteViewRecorder`), 홈 도착 확인, 멘션 읽음은 `useTabVisible()`이 참일 때만 보낸다. 학생 홈의 자동 갱신도 보이는 동안만 돈다. 가이드 공개가 닫히면 서버 페이지가 `WorkRouteUnavailable revoked`를 함께 돌려주고 호스트가 열린 가이드 탭을 접근 불가로 바꾼다. 보던 장만 회수돼 그 주소가 404여도 같다.
- 학생은 캘린더 상세 패널에서 노트를 바로 고친다. 패널 편집기는 문서 예산에 양보하는 자리(`yields`)로 등록한다. 같은 노트의 탭이 열리면 저장·동기화를 확인한 뒤 자리를 넘기고 패널은 저장 HTML을 보인다. 이미 다른 탭에 열린 노트는 처음부터 저장 HTML로 보인다. 패널이 감춰지면 저장을 확인하고 자리를 내놓으며, 확인하지 못하면 편집기를 유지한다.
- 분석 제출이 끝나면 `finishDraft`가 `analysis:` 탭을 `submission:`으로 바꾼다. 보지 않는 칸이면 초점과 주소를 두고, 제출 상세가 이미 열려 있으면 분석 탭을 닫고 그 상세를 새로 받는다.
- 메뉴 아래 줄과 메뉴 줄 끝 키는 현재 스위치에서 작업으로 열 수 있는 주소에만 두고, 호스트가 등록한 `WorkMenuActions`를 부른다. 탭 없는 홈에서 옆에 열 때는 홈을 먼저 탭으로 등록한 뒤 새 작업을 옆 칸에 열고 초점을 옮긴다. 이탈 확인과 탭 한도는 기존 경로를 그대로 지난다.
- `WORK_TABS_ENABLED`는 관리자에게 기본 켜짐이며 `0` 또는 `false`로 탭 진입을 끈다. `WORK_SPLIT_ENABLED`를 끄면 같은 작업 탭을 한 화면씩 사용한다. `WORK_DOCUMENTS_ENABLED`는 새 노트·지난 저장본·가이드 편집·새 게시물·이력·휴지통을 공용 탭에 연결하고 두 노트 분할을 허용한다. 대화 내 답글과 수정은 기존 서버 권한을 따른다. 새 질문 작성은 학생 등록표에만 있다. `WORK_MEMO_TABS_ENABLED`는 하루 메모와 메모판을 연결한다.
- `WorkTabDrag`는 마우스·펜의 pointerdown에서 5px 이상 이동한 뒤 미리보기만 갱신한다. `workDropLayout`은 놓기 순간 기존 탭 ID의 배치와 선택 대상만 결정한다. 기존 활성 작업이 계속 보이면 주소와 초점을 유지하며 조합 중 놓기는 기존 compositionend 처리에서 적용한다. 교체되어 숨긴 작업의 본문은 계속 탭 호스트가 소유하며 문서 편집 플래그와 저장 담당 규칙을 따른다. 미니 플레이어가 예약한 공간은 드롭 범위에서 제외한다. 분할 탭을 탭 목록의 빈 영역에 놓으면 상대 작업만 표시한다. 다른 탭 위에 놓으면 순서를 바꾼다. 분할 본문은 같은 region과 키를 유지하고 제목 머리줄을 렌더하지 않는다.
- 열린 작업이 0~1개이거나 복원 준비 중이면 작업 막대·모바일 작업 키를 마운트하지 않고 본문 작업 막대 오프셋도 적용하지 않는다. 마지막 활성 작업을 닫은 뒤 업무함은 정식 페이지 본문을 탭 없이 표시한다. 다시 연 작업부터 탭 호스트가 본문을 소유한다. 복원 제안은 막대와 별개다. 숨은 막대의 선택기·고정·닫기는 계정 메뉴에서 쓸 수 있다. 한 작업의 브라우저 뒤·앞은 해당 탭의 기존 방문 위치를 재사용하고, 변경되지 않은 본문에서 막대가 출현·제거될 때는 스크롤을 보정한다. 작업 탭으로 처리하는 배경 수정키 클릭은 본문 초점을 유지한다. 탭 없는 업무함도 작업 화면의 정식 서버 주소를 유지하며 배경 작업을 포함해 새 탭을 열면 다시 일반 탭 탐색을 사용한다.
- 정식 페이지가 세션과 대상 권한을 검사하고 `RouteEntry`로 본문을 넘긴다. 새 노트 첫 저장은 직접 생성에 쓰는 파생 ID를 탭에 결합한다. 해당 탭이 활성 주소를 소유할 때만 주소를 바꾼다. 지난 저장본은 읽기 전용이고, 같은 리소스의 “여기서 편집”에서 노트 문맥과 쓰기 권한을 다시 검사한다.
- 편집을 승인한 저장본은 같은 작업의 정식 노트 주소로 바뀐다. 출발 문맥은 저장본을 열거나 승격을 확인할 때만 사용한다. 추가 문서 토큰의 적용 대상은 작업에서 만든 새 노트·새 게시물, 가이드 편집, 저장본 승격과 두 노트 분할의 추가 노트다. 단독 기존 노트, 게시물 수정, 답글·답글 수정의 토큰은 기존 권한을 사용한다. 구형 보조 칸은 해당 기능 스위치가 꺼진 경우의 롤백 경로로 분리한다.
- 열린 작업은 최대 여덟 개, 실제 본문은 여섯 개다. 한도에 닿으면 사용자가 숨은 읽기 탭을 대기로 보내거나 하나를 닫는다. 고정 또는 편집 상태가 있는 문서는 자동 대기시키지 않는다. 대기 탭은 본문과 연결을 해제하고 재진입 때 서버의 정식 권한 확인을 다시 거친다. 기존 탭 선택·닫기는 스크롤 억제 replace를 쓰고 새 작업과 확정한 탐색에는 push를 쓴다. 일반 메뉴와 링크는 현재 활성 탭 또는 클릭한 분할 칸에서 이탈 검사를 거친 뒤 다른 리소스로 이동하고 같은 탭 ID와 뒤·앞 이력을 유지한다. 같은 작업이 이미 열린 경우 그 탭을 선택한다. + 및 명시적 새 작업은 선택해 열고, ⌘/Ctrl+클릭은 서버 본문 없는 배경 대기 작업, ⌘/Ctrl+Shift+클릭은 즉시 선택하는 새 작업으로 처리한다. 가운데·단독 Shift·Alt 클릭과 외부·미지원 주소는 브라우저 동작을 유지한다. 탭 안의 이력·최근 닫은 경로는 현재 앱 문서에만 유지한다.
- 본문 61rem 이상에서 기본 50:50의 두 칸과 같은 손잡이를 쓴다. 새 작업은 초점 칸에 표시하고 상대 칸과 위치는 유지한다. 작은 폭에서는 선택한 화면만 표시하고, 다시 넓어지면 이전 배치와 비율을 복원한다. 일반 분할과 주 노트에 딸린 기존 보조 칸은 겹쳐 열지 않는다.
- 탭 본문은 경로·활성·가시 상태를 context에서 읽는다. 닫을 때 그 탭과 딸린 보조 칸만 검사한다. 숨은 화면은 자동 갱신과 Q&A 알림 연결을 쉰다. 서버 액션이 갱신을 요청하면 해당 작업이 활성 주소를 소유할 때 실행한다. 로그아웃·창 닫기는 열린 작업을 합산한다.
- 노트·보조 칸·탭의 Q&A와 게시물 실시간 작성본은 두 문서 예산을 공유한다. Q&A 대화는 답글 쓰기를 시작하거나, 관리자가 업무함 "답하기"로 답변 대기 질문을 열거나, 미전송 로컬 작성본을 복원할 때 예산에 등록한다. 숨은 실시간 작성본에 미전송 변경이 있으면 서버 동기화를 확인할 때까지 편집기와 이탈 보호를 유지한다. 첫 후보 저장이 실패하면 다음 후보를 확인한다. 노트의 이탈 저장은 같은 provider를 깨워 동기화를 확인한다.
- 가이드 편집과 새 노트도 같은 예산에 등록한다. 예산과 문서 ID 등록은 노트의 파생 ID와 캘린더 편집기까지 포함한다. 미전송 변경과 업로드가 있는 작성본을 보관하지 않는다. 이미 연 추가 문서의 토큰은 `WORK_DOCUMENTS_ENABLED`가 꺼지면 읽기 전용으로 갱신하고, 옛 보조 칸 토큰은 `NOTE_PANE_EDIT_ENABLED`를 독립적으로 검사한다.
- 주 수업 노트는 첫 편집 노트 또는 사용자가 선택한 노트다. 타이머는 노트별로 유지하고 수업 단축키는 활성 주 노트 안의 초점에서만 받는다. 하루 메모는 정식 날짜·학생 주소를 가진다. 노트에서 연 주소는 서버에서 원래 대상·그룹을 재검증하며, 다른 위치에서는 같은 메모의 편집 소유자로 이동한다.

- `WORK_ADMIN_ENABLED`를 끄면 관리자 업무함, 전체 노트, 학생·과제·일정과 운영 화면을 기존 경로에서 사용한다. 학생과 제출 ID를 각각 확인한다. 수강 종료나 접근 권한 회수가 확인되면 해당 학생의 상세, 새 노트, 하루 메모, 개인 노트 탭의 입력을 기기에 보관하는 기존 기능을 호출하고 본문을 접근 불가 상태로 바꾼다. 관리자 과제 목록은 조회만 하며, 관리자가 `정기 회차 갱신`을 눌렀을 때 기존 규칙으로 누락된 회차를 생성한다.
- 작업 일정의 학생·날짜·보기·항목은 해당 작업 주소에서 읽는다. 보이는 두 칸 모두 현재 KST 기간을 조회한다. 자동 조회에는 외부 캘린더 요청과 DB 쓰기가 없으며, `외부 구독 일정 불러오기`를 눌렀을 때만 업무함·학생 상세·선택한 학생의 일정에서 외부 구독을 읽는다. 일시 미리보기는 해당 칸에서 열고 노트 미리보기에는 저장 HTML을 표시한다. 정식 상세가 있는 항목은 새 작업이나 옆 칸으로 옮길 수 있다. 제출 미디어는 재생을 시작한 화면이 소유하고 다른 화면이 재생을 시작하면 인계한다.
- 가입 링크, 임시 비밀번호, 구독 URL의 원문은 칸이 보이는 동안만 유지한다. 두 칸 사이에서 초점이 바뀌어도 같은 칸에 표시하고, 칸을 숨기면 원문과 열린 확인을 지운다. 숨기기 전 요청의 늦은 응답은 다시 노출하지 않는다.
- 새로고침 시 같은 창의 배치를 8시간 이내에 복원한다. 기기에 이어 열기를 켰다면 7일 이내의 직전 창을 다시 열도록 제안한다. 기본은 꺼짐이다. 버전·계정·역할·역할별 허용 정식 경로를 검증한 descriptor만 이용하며 제목·본문·검색어·서명 주소·일회성 비밀·중첩 복귀 경로는 저장하지 않는다. 딥링크의 현재 화면을 우선하고 화면에 보이는 분할 상대만 정식 서버 경로로 확인한다. 나머지는 이름 없는 대기 작업으로 두며 실제 선택 시 권한을 확인한다. 초기 폭이 좁으면 확대만으로 대기 탭의 주소를 왕복하지 않고 분할 칸에서 다시 불러오기를 선택한다. 일정의 주·월 보기와 학생 노트의 정식 경로도 배치에 반영하며 재방문 제안을 거절하면 현재 작업을 다음 제안 대상으로 저장한다.
- bfcache로 들어갈 때 기존 화면을 가리고 복귀 시 서버 세션을 확인한다. 동일 계정도 새 인증 화면에서 descriptor로 다시 시작한다. 다른 계정 또는 로그아웃 시 해당 기기의 작업 배치를 삭제하고, 다른 창에도 계정 변경 신호를 보낸다. 권한 거절·삭제된 대기 작업은 접근 불가 상태로 표시하며 일시 오류는 다시 시도할 수 있다. 서버가 다른 정식 화면으로 이동시킨 경우에는 그 화면의 서버 본문·권한 정보를 등록하고 이전 대기 항목을 목적지 탭으로 교체하거나 기존 목적지 탭을 선택한다.
- 관리자 문서·날짜 메모 작업 기능이 모두 켜진 일반 호스트는 옛 보조 칸 reducer와 보조 읽기를 마운트하지 않는다. `WORK_TABS_ENABLED`, `WORK_DOCUMENTS_ENABLED`, `WORK_MEMO_TABS_ENABLED` 중 하나를 끈 경우에만 독립 롤백 호스트를 사용한다. 기존 보조 날짜 메모 복구 키가 같은 계정과 노트에 남아 있으면 하루 메모 대기 descriptor로 한 번 옮긴다.

### 옆 노트 실시간 편집

- 저장본에서 “여기서 편집”을 누르면 `openNoteReferenceEditor`가 관리자 세션, 활성 학생과 주 화면 범위, 대상의 쓰기 접근을 다시 확인한다. `NotePane`은 같은 `NoteEditorForm`과 노트 수정 action을 쓰고 document ID별 room·저장 담당·IndexedDB·revision에 연결한다. 칸을 닫으면 해당 편집기의 provider·WebSocket·기기 저장소 연결을 해제한다.
- 셸은 주 편집기의 실제 room ID를 등록한다. 새 노트의 결정적 생성 ID와 캘린더 패널도 그 ID를 쓴다. 이미 옆에 열린 노트를 링크로 열면 편집 칸에 초점을 준다. 뒤로·앞으로가 주소를 먼저 확정했으면 주 화면에서 기존 편집 위치로 연결한다. 모든 경우에 같은 노트의 편집기를 하나만 마운트한다.
- 옆 칸 Yjs 검사는 명시적 닫기·교체와 로그아웃에 적용한다. 주 주소가 바뀌는 동안에는 옆 편집기를 셸에 유지한다. 다른 화면에선 편집 본문을 가리고 복귀와 닫기 키를 제공한다. 문서 이탈은 기존 공동 편집 보호를 사용한다.
- 보조 실시간 편집은 기본 켜짐이다. Worker 변수 `NOTE_PANE_EDIT_ENABLED`에 `false` 또는 `0`을 주면 새 편집 진입을 숨기고 이미 열린 보조 room은 토큰 재발급 때 읽기 전용으로 전환한다. 일반 노트와 저장본·날짜 메모는 각자의 경로를 유지한다. 보조 토큰 재발급은 관리자와 활성 학생의 기존 개인 노트만 허용한다.
- 읽기 권한으로 바뀌면 미전송 입력을 보관함 사본으로 남기는 기존 복구 절차를 사용하며, 지난 미전송 표시가 보조 닫기·교체와 로그아웃을 막지 않는다. 쓰기 권한을 유지한 상태에서 저장에 실패하면 옆 노트 입력을 이 기기에 남기고 닫거나 교체할 수 있다. 현재 Yjs 문서의 IndexedDB 트랜잭션이 완료되어야 진행하며, 업로드·복원 반영 중이거나 기기 보관을 확인할 수 없으면 열린 채로 유지한다.

### 노트 옆 날짜 메모 (FR-047)

- 날짜 메모 보조 칸은 `DateMemoPane`과 같은 행을 편집하는 `InstructorMemoEditor`를 쓴다. 본문·이력·저장 요청은 관리자와 활성 학생, 유효한 날짜, 현재 주 노트의 개인·그룹 범위를 다시 확인한다. 날짜 이동은 주 노트 날짜와 독립적이다. 최근 날짜는 펼칠 때 한 학생의 최근 6개 날짜만 읽으며, 보조 칸에서 메모의 정식 화면으로 이동할 수 있다. 같은 actor·학생·날짜는 한 에디터만 사용하고 다른 위치는 미리보기와 초점 이동을 제공한다.
- `PaneHost`가 칸을 가리거나 폭을 바꿔도 주 편집기와 보조 메모를 마운트한 상태로 유지한다. 두 칸 너비는 CSS 컨테이너를 기준으로 제한하고 사용자가 조절한 비율은 계정 정보 없는 `portal-pane-ratio` 기기 쿠키에 보관한다. 날짜 메모 복구 제안은 세션 스토리지에 계정·주 노트 경로·학생·날짜·버전·만료 시각만 8시간 저장하고, 기록을 복구할 때 접근을 다시 확인한다. 메모 본문 초안은 기존 로컬 초안 저장소에 남는다.
- 이탈 판정은 보조 닫기·교체·날짜 변경에서 보조 메모만 검사한다. 주 화면 이동에서는 열려 있는 수업 도구와 보조 칸의 메모 저장을 확인한다. 공동 편집 노트는 기존 기기 보관과 문서 이탈 보호를 사용한다. 먼저 최신 입력으로 저장을 요청하며, 사용자가 취소하거나 확인할 때까지 이동을 보류한다. 저장 실패나 충돌 시 이 기기 초안 보관에 성공한 뒤 이동할 수 있다. 로그아웃을 선택하면 기기 초안을 정리한다는 안내가 먼저 나온다. 이미 일어난 브라우저 뒤·앞 이동은 셸에 보조 메모를 보존해 저장과 복귀를 제안한다. 다른 노트에서는 이전 학생의 메모를 가린다. 등록된 이탈 판정은 셸이 해제될 때 제거한다.

## 커뮤니티 활동명과 새 글 표시

- `profiles.nickname`(`0051`): null은 아직 고르지 않음, 빈 글은 실명 사용. 커뮤니티 이름은 `communityAuthorName(isAdmin)`, 멘션 표식은 읽을 때 `displayMentions`가 지금 이름으로 바꾼다. `session.user.name`은 실명이고 활동명은 `session.user.nickname`이다.
- `community_post_views`(`0051`): 사람마다 게시물을 마지막으로 본 시각. `queryCommunityUnread`가 새 글(90일 안)과 새 댓글을 세고, `GET /api/community/unread`가 본인 것만 준다. `post_reads`(처음 읽은 시각)와 뜻이 다르다.
- `survey_views`(`0055`): 학생이 설문을 처음 연 시각. 새 설문 표시와 결과의 읽음에 쓴다. `모두 읽음`은 `community_post_views`만 고치고 `post_reads`는 만들지 않는다.
- 저장별 알림: `pushMode=silent`는 관리자 session일 때만 푸시를 건너뛴다(`src/lib/push/silent.ts`).
