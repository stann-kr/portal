# 배포 가이드

## 개요

`portal`은 OpenNext for Cloudflare를 통해 Cloudflare Worker로 배포한다. D1 database와 R2 bucket binding을 사용한다.

## 아티스트·레이블 목록 배포 전 확인

- 승인된 작업 창에서 D1 백업과 복구 지점을 확보하고 새 코드보다 먼저 `0049_digging_names.sql`을 적용한다. 새 표 `digging_names`와 학생·종류·이름 키의 고유 인덱스만 추가한다. 기존 행 변환은 없다.
- 배포 후 학생과 관리자의 목록 편집, 아티스트만 등록한 날의 업무함·피드백, 수강 종료 기록의 읽기 전용 표시를 확인한다. 코드 롤백 시 표를 남겨 기록을 보존한다.

## 배포 대상

| 항목 | 값 |
|---|---|
| Worker name | `portal` |
| Custom domain | `portal.stann.kr` |
| Worker entry | `worker.ts` (OpenNext fetch 합성) |
| Scheduled production entry | `worker.ts` (`wrangler.scheduled.toml`) |
| Maintenance entry | `src/workers/maintenance.ts` (`wrangler.maintenance.toml`) |
| Static assets binding | `ASSETS` |
| D1 binding | `DB` |
| D1 database | `portal-db` |
| R2 binding | `BUCKET` |
| R2 bucket | `portal-storage` |
| Worker 실행 위치 | `[placement] region = "aws:ap-northeast-2"`(D1이 서울 ICN에 있다). `smart`는 요청이 적으면 접속 지점에서 그대로 돈다. 배포 뒤 응답의 `cf-placement`가 `remote-ICN`(접속 지점이 서울이면 `local-ICN`)인지 확인한다. |
| Durable Object binding | `DOC_ROOMS`(class `DocumentRoom`, SQLite 저장. 문서별 실시간 공동 편집 room. `wrangler.toml`·`wrangler.scheduled.toml` 모두 정의) |
| Rate Limiting | `ACCOUNT_CLEANUP_RATE_LIMITER`(익명 정리 상태 조회, 분당 30회), `PASSWORD_ATTEMPT_RATE_LIMITER`(비밀번호 확인은 접속 주소·용도별, 테스트 알림은 계정별 분당 10회) |
| Email | `EMAIL`(`[[send_email]]`, 가입 링크 메일 발송. secret 없음) |

현재 source-controlled Wrangler 설정은 production Worker `portal`만 정의한다. 별도 development Worker·D1·R2 설정과 branch별 Workers Builds trigger는 저장소에서 확인되지 않으므로, 중앙 배포 계약의 development/production 분리는 아직 완료됐다고 볼 수 없다. remote 설정을 확인하거나 바꾸는 작업은 별도 승인 범위다.

## 운영 상태 확인 기준

이 문서의 설정과 검증 조건은 저장소의 코드 계약이다. 현재 운영 상태는 대상 환경,
확인 시각, commit SHA와 실제 Worker version을 함께 대조해 비공개 운영 기록에 남긴다.
과거 배포 기록이나 로컬 build 성공만으로 오늘의 migration·Cron·기능 활성화를 판정하지 않는다.

| 항목 | 저장소에서 확인할 수 있는 것 | 운영 적용을 확인하는 증거 |
|---|---|---|
| D1 migration | SQL·journal·snapshot `0000~0044`, 메모리 DB에서 체인·schema 검증 | 대상 D1의 적용 목록과 실제 schema·FK, 그 목록에서 계산한 pending 범위 |
| 학생 작업 탭 | migration 없음. `STUDENT_WORK_TABS_ENABLED`가 없으면 켜짐 | 끄려면 활성 Worker에 `0` 또는 `false`를 두고 새로 불러온 학생 화면에 탭과 `나란히 보기`가 없는지 확인한다. 관리자의 `WORK_*` 스위치는 학생에게 영향이 없다 |
| 계정 삭제 | `0012`와 삭제·정리 구현, application 설정의 `ACCOUNT_DELETION_ENABLED="false"` 기본값 | 활성 Worker의 유효 flag, 기기 adoption, 승인된 삭제·정리 smoke |
| 예약 정리 | `worker.ts`의 `scheduled` handler, Workers Logs 설정, source에 없는 Cron trigger | 원격 trigger 주기, 대상 version의 실제 scheduled invocation, backlog·실패·alert 증거 |
| 외부 캘린더 | `0013` 구독 테이블과 `EXTERNAL_CALENDAR_ENCRYPTION_KEY` 요구 조건 | 대상 schema, secret 설정 확인, 승인된 연결·읽기·교체·해제 smoke |
| 본문 이미지·업로드 | `0014`의 `DOCUMENT_IMAGE`·`PRIVATE_NOTE` 허용, `PUT /api/media/upload/[id]`와 `BUCKET` binding 사용(R2 S3 secret 불필요) | 대상 D1의 `0014` 적용, 활성 Worker의 `BUCKET` binding, 승인된 업로드·표시·권한 smoke |
| 과제 출제·정기 과제 | `0015`의 `assignment_tasks`·`assignment_recurrences`와 `assignments`·`feedbacks` 행 보존 rebuild, 조회 시 회차 생성(Cron 불필요) | 대상 D1의 `0015` 적용과 기존 제출·피드백 row count, 승인된 출제·제출·피드백 smoke |
| 공용 가이드 | `0016`의 `guide_pages`·`guide_assets`·`qna_guide_anchors`, `scripts/guide-import/build.ts` seed 출력 | 대상 D1의 `0016` 적용, 승인된 seed 적용(D1 행·R2 `guide/` 객체), 학생·관리자 열람·편집·질문 smoke |
| 캘린더 양방향 동기화 | `0017` 연결·매핑·link·반복 일정 table, `GOOGLE_CALENDAR_CLIENT_ID`·`GOOGLE_CALENDAR_CLIENT_SECRET`·`EXTERNAL_CALENDAR_ENCRYPTION_KEY` 요구 조건, `AUTH_URL` 기준 redirect URI | 대상 schema, secret 설정 확인, Google Cloud OAuth client의 redirect URI, 승인된 연결·매핑·양방향 반영·해제 smoke |
| 캘린더 실시간 반영 | `0018` 알림 채널 table, `/api/calendar-connections/google/notify`, `worker.ts` `scheduled`의 캘린더 동기화. source에 없는 Cron trigger | 원격 Cron 주기, 대상 version의 실제 scheduled invocation, Google 채널 등록·갱신과 알림 수신 로그 |
| 웹앱 푸시 알림 | `0024` 구독·`0025` 끈 종류 table, `VAPID_PUBLIC_KEY`·`VAPID_PRIVATE_KEY`(선택 `VAPID_SUBJECT`) 요구 조건, 없으면 알림만 꺼짐 | 대상 D1의 `0024` 적용, secret 설정 확인, 승인된 기기에서 알림 켜기·테스트 알림 수신 |
| 학생 수강 종료 | `0032`의 `profiles.account_status`(기본 ACTIVE)·`archived_at` 칸 추가 | 대상 D1의 `0032` 적용과 `PRAGMA table_info(profiles)`, 모든 계정이 ACTIVE인지(`SELECT account_status, COUNT(*) FROM profiles GROUP BY 1`) |
| 커뮤니티 댓글 답글 | `0033`의 `comments.parent_id`(nullable, FK 없음)·`comments_parent_idx` 추가 | 대상 D1의 `0033` 적용과 `PRAGMA table_info(comments)`, 기존 댓글이 모두 원 댓글인지(`SELECT COUNT(*) FROM comments WHERE parent_id IS NOT NULL` = 0) |
| 게시물 읽음 | `0034`의 `post_reads` 새 표(게시물·학생 복합 기본키, `first_read_at`, 게시물·계정 cascade)와 `post_reads_student_idx` | 대상 D1의 `0034` 적용과 `PRAGMA table_info(post_reads)`·`PRAGMA foreign_key_list(post_reads)`, 처음에는 빈 표 |
| 과제 임시 저장 | `0035`의 `assignment_drafts` 새 표(계정·key 복합 기본키, 과제 FK, version, 계정·과제 cascade)와 `assignment_drafts_owner_task_idx` | 대상 D1의 `0035` 적용과 `PRAGMA table_info(assignment_drafts)`·`PRAGMA foreign_key_list(assignment_drafts)`, 처음에는 빈 표 |
| 알림 보내기·다시 알리기 | `0037`의 `push_notices`·`push_notice_recipients`·`post_reminders` 새 표와 index 3개 | 대상 D1의 `0037` 적용과 `PRAGMA table_info(push_notices)`·`PRAGMA foreign_key_list(push_notice_recipients)`, 처음에는 빈 표 |
| 과제 완료·디깅 피드백 | `0038`의 `assignment_occurrence_skips`·`digging_feedbacks` 새 표, `assignment_tasks.closed_at`·`feedbacks.updated_at`·`comments.updated_at` 칸, `digging_playlists` 재구성(`dug_on`) | 대상 D1의 `0038` 적용과 `PRAGMA table_info(digging_playlists)`(dug_on), 재구성 전후 `digging_playlists` 행 수가 같은지, `PRAGMA foreign_key_check` 빈 결과 |
| 가이드 휴지통·이력·Q&A 고치기·그룹 해제 | `0039`의 `guide_page_revisions`·`qna_reply_revisions` 새 표, `guide_pages.deleted_at`·`deleted_by_id`·`lesson_groups.dissolved_at` 칸 | 대상 D1의 `0039` 적용과 `PRAGMA table_info(guide_pages)`·`PRAGMA table_info(lesson_groups)`, 새 두 표는 처음에 빈 표, `PRAGMA foreign_key_check` 빈 결과 |
| 가이드 되돌리기 세대 | `0040`의 `guide_pages.collab_lifecycle`(NOT NULL 기본 0) | 대상 D1의 `0040` 적용과 모든 가이드가 0인지(`SELECT COUNT(*) FROM guide_pages WHERE collab_lifecycle <> 0`) |
| 시점 구간 | `0041`의 `feedbacks.time_marker_end`·`comments.time_marker_end_seconds`(nullable, CHECK) 칸 추가 | 대상 D1의 `0041` 적용과 `PRAGMA table_info(feedbacks)`·`PRAGMA table_info(comments)`, 처음에는 모두 NULL(`SELECT COUNT(*) FROM feedbacks WHERE time_marker_end IS NOT NULL` = 0, 댓글도 같음) |
| 마감 없는 정기 과제 | `0042`의 `assignment_recurrences.has_due`(NOT NULL 기본 1, CHECK) | 대상 D1의 `0042` 적용과 `PRAGMA table_info(assignment_recurrences)`, 처음에는 모두 1(`SELECT COUNT(*) FROM assignment_recurrences WHERE has_due <> 1` = 0) |
| 날짜별 수업 메모 | `0043`의 `instructor_memos.memo_date`(nullable, CHECK), 학생 메모 unique index 재생성, 학생·날짜 unique index | 대상 D1의 `0043` 적용과 `PRAGMA table_info(instructor_memos)`, `PRAGMA index_list(instructor_memos)`(student_unique·student_date_unique), 처음에는 모두 NULL |
| 노트 학생 열람 | `0044`의 `note_views` 새 표(노트·학생 복합 기본키, FK cascade 둘)와 학생 index | 대상 D1의 `0044` 적용과 `PRAGMA table_info(note_views)`·`PRAGMA foreign_key_list(note_views)`, 처음에는 빈 표 |
| 노트 읽기 전용·버전 편집자 | `0036`의 `private_notes.student_read_only`(기본 0)·`private_note_revisions.contributor_ids`(nullable) 칸 추가 | 대상 D1의 `0036` 적용과 `PRAGMA table_info(private_notes)`·`PRAGMA table_info(private_note_revisions)`, 모든 노트가 0인지(`SELECT COUNT(*) FROM private_notes WHERE student_read_only <> 0`) |
| 그룹레슨 | `0029` 그룹·멤버 table과 `private_notes.group_id`, `0030` `document_tombstones.group_id`와 media UPDATE trigger 넷 재생성 | 대상 D1의 `0029`·`0030` 적용과 `lesson_groups`·`lesson_group_members` 존재, 관리자 학생 목록의 그룹 만들기 |
| 배포 환경 분리 | 현재 tracked 설정의 Worker는 `portal` | development/production Worker·D1·R2·route·secret·branch trigger 각각의 inventory |

운영 확인은 기존 상태 조회, migration·secret·trigger 변경, 데이터 쓰기 smoke를 구분해 승인된
범위에서 수행한다. secret·캘린더 URL·학생 본문은 확인 기록에 넣지 않는다.

## 사전 체크리스트

- build·upload 환경은 Node.js 22 이상이어야 한다.
- Wrangler 인증이 유효해야 한다.
- Wrangler user API token은 `.env.cloudflare.example`을 참고해 Git에서 제외된 `.env.cloudflare`에 mode `600`으로 보관하고, 원격 명령 직전에만 source한다. Next/OpenNext가 자동 로드하는 `.env`·`.env.local`에 두면 server build artifact에 포함될 수 있으므로 금지한다.
- D1 database와 R2 bucket이 존재해야 한다.
- 대상 Worker를 promotion하기 전에는 승인된 작업 창에서 실제 pending migration을 적용·검증해야 한다. 비호환 migration은 maintenance 진입 전에 미리 적용하지 않는다.
- auth secret과 기타 secret은 배포 환경에만 설정한다.
- 실시간 공동 편집 코드는 `DOC_ROOMS` Durable Object binding과 첫 배포 때의 `[[migrations]] tag="v1-document-rooms"`(`new_sqlite_classes=["DocumentRoom"]`)가 필요하다. D1 migration은 없다. 연결 토큰 서명은 이미 secret인 `AUTH_SECRET`에서 파생하므로 새 secret은 없다. 2026-11-01 남은 한계 보완(L1~L10)도 D1 migration·새 secret 없이 DO class·binding·`v1-document-rooms` migration이 그대로이며, 새 DO 저장 표(`room_blob`, `room_meta`의 generation·seq·changedAt)는 DO가 스스로 만들고 DO alarm을 쓴다. 2026-11-02 remount 없는 복원도 DO class·binding·migration·D1·secret 변경이 없다(복원 기록은 기존 `room_blob` 행). 런타임 의존성 `linkedom`이 추가돼 서버 action·토큰 route가 HTML을 편집기 schema로 읽는다(`build:worker` 번들에 포함). DO class를 만드는 첫 배포는 되돌리기 어려우므로(class를 나중에 지우려면 `deleted_classes` migration이 필요해 가볍게 제거하지 않는다) 승인된 배포에서만 수행하고, Workers 요금제(DO 사용 가능 여부)와 DO 요금(요청·duration·SQLite 저장)을 사전에 확인한다.
- 노트 이력 단계 보관(2026-11-02)은 `0021_note_revision_pruning`이 필요하다. `private_note_revisions_guard_delete` trigger만 바꿔, 문서가 남은 노트의 최신보다 앞선 `UPDATE` 이력 삭제를 허용한다(CREATE·복원·휴지통·BASELINE·최신 이력과 tombstone 규칙은 그대로). 이전 Worker는 이력을 지우지 않으므로 schema가 양방향 호환되어 promotion 전에 먼저 적용한다. 적용 직전 export·checksum·Time Travel bookmark를 확보한다. 첫 배포는 2026-11-02에 `wrangler deploy`(wrangler.toml)로 DO migration을 적용했고(version 69b2648a), 이후 배포는 Workers Builds upload + `versions deploy` 경로다.
- 수업 도구·비밀 메모(2026-11-02)는 `0022_instructor_memos`가 필요하다. 새 표 두 개와 index만 만들고 기존 표·trigger는 바꾸지 않아 이전 Worker와 양방향 호환되므로 promotion 전에 먼저 적용한다. 노트 문서 페이지(관리자)와 학생 상세 개요가 이 표를 읽으므로 적용 전 promotion은 관리자 화면 오류가 된다. 적용 직전 export·checksum·Time Travel bookmark를 확보한다. DO·secret·binding 변경은 없다.
- 외부 공개 레슨 캘린더를 활성화하려면 `EXTERNAL_CALENDAR_ENCRYPTION_KEY`를 32-byte base64 또는 base64url secret으로 환경마다 안정적으로 설정한다. 값 자체는 저장소·문서·로그에 남기지 않으며, 기존 구독이 있으면 key를 임의로 교체하지 않는다. `0013` migration 적용과 key 설정 전에는 연결 기능을 운영에 사용하지 않는다.
- production deploy 전 admin/student smoke 계정과 test data를 준비한다.
- Cloudflare Workers Builds를 기본 배포 주체로 사용하고 development는 `dev`, production은 `main` push만 고정 Worker 배포를 시작하도록 분리한다. 두 환경의 Worker, binding, secret, D1, R2와 route를 공유하지 않는다.
- trigger branch, required release gate, 예상 commit SHA, Active Deployment와 대상 URL smoke를 확인하기 전에는 배포 성공을 보고하지 않는다.
- 현재 저장소에는 development 설정이 없으므로 feature/fix branch를 `dev`에 통합해도 development 자동 배포를 가정하지 않는다. remote trigger와 resource 분리가 확인될 때까지 `BLOCKED`로 다룬다.
- 비호환 migration 작업 창에는 자동 promotion을 중지하거나 upload-only 절차로 전환한다.
- OpenNext Cloudflare 빌드는 지원 기간이 끝난 Next.js major를 거부한다. 2026-10-26에 Next.js 15.5.22 → 16.4.3, OpenNext 1.20, wrangler 4.152로 올렸고 플래그 없이 빌드한다. 인증 관문은 `src/proxy.ts`(Next 16 proxy, Node.js runtime)로 옮겼다. OpenNext Cloudflare 1.20은 이를 Node.js middleware로 묶으며 빌드 때 "experimental, not officially maintained" 경고를 낸다. 운영 동형 로컬(wrangler dev)에서 비로그인 차단·로그인·역할 이동·세션 갱신·mutation 요청의 갱신 cookie 제거·로그아웃을 확인했다(2026-10-26). 출시 뒤 운영 smoke에서 같은 흐름을 다시 확인하고, 문제가 생기면 `src/middleware.ts`로 되돌리는 commit 하나로 복구한다. 2026-11-20에 Next.js 16.4.3 → 16.4.6(`eslint-config-next` 같은 버전)으로 올렸다. 16.4.3은 보안 권고 때문에 `build`·`build:worker`·`next dev`의 첫 실행이 멈추고 재실행해야 통과했는데, 16.4.6에서는 첫 실행에 통과한다. 코드 변경은 없다.
- 본문 이미지·Worker 업로드 코드는 `0014`가 필요하다. `0014`는 `media_objects`의 허용 값을 넓히는 table rebuild라 기존 코드와 호환되므로 promotion 전에 먼저 적용한다.
- 과제 출제·가이드·캘린더 양방향 동기화 코드는 `0015`·`0016`·`0017`이 필요하다. 세 migration은 열을 지우거나 CHECK를 좁히지 않아(열 추가·nullable 전환·허용 값 확장·새 table) 이전 Worker와 schema가 호환되므로 promotion 전에 먼저 적용한다. 다만 `0015`는 실제 제출이 있는 `assignments`·`feedbacks`를, `0016`은 `document_server_drafts`를 행 보존 table rebuild하므로 적용 직전 export·checksum·Time Travel bookmark를 확보한다. 이전 Worker 코드는 링크 없는 제출(글 제출)을 고려하지 않으므로, 새 Worker에서 글 제출이 생긴 뒤 이전 Worker로 되돌리는 경우 과제 화면을 다시 확인한다.

### 외부 캘린더 전환 gate

연결 상태 조회와 연결·해제 action은 `external_calendar_subscriptions`를 사용한다.
구독자가 아직 없어도 해당 테이블이 필요하므로, 이 코드를 포함한 Worker를 promotion하기 전에
대상 D1에 `0013`이 적용됐는지 확인한다.

1. 대상 D1의 실제 적용 목록을 확인하고 pending 범위를 확정한다. 기존 적용 migration을 추정해 다시 실행하지 않는다.
2. pending이 있으면 승인된 작업 창에서 호환성·백업·복구 조건을 확인하고 적용한 뒤 schema·FK를 검증한다.
3. 대상 환경의 안정적인 암호화 key를 확인한다. 기존 구독의 복호화에 쓰이는 key는 임의 교체하지 않는다.
4. schema와 secret 조건을 갖춘 target version을 전환하고, 승인된 fixture로 학생·관리자 조회와 연결·교체·해제를 검증한다.

### 캘린더 양방향 동기화 전환 gate

연결 설정 화면(`/dashboard/admin/calendar-sync`)과 레슨·일정 저장 뒤 push는 `0017`의 table을 사용한다.
매핑이 없어도 조회·쓰기 경로가 table을 읽으므로, 이 코드를 포함한 Worker를 promotion하기 전에
대상 D1에 `0015~0017`이 적용됐는지 확인한다.

1. 대상 D1의 실제 적용 목록을 확인하고 pending 범위를 확정한다(`0015 → 0016 → 0017 → 0018` 순서).
2. 승인된 작업 창에서 full export·checksum과 D1 Time Travel bookmark를 확보한 뒤 pending을 순서대로 적용하고 schema·FK·`assignments`·`feedbacks`·`document_server_drafts` row count를 검증한다.
3. 대상 환경의 `EXTERNAL_CALENDAR_ENCRYPTION_KEY`, `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`과 `AUTH_URL`을 확인한다. secret이 없으면 해당 연결 기능만 꺼지고 설정 화면이 "설정 필요"를 안내한다.
4. target version을 전환하고 관리자 연결·학생 매핑·포탈 → 외부 반영·외부 → 포탈 반영·연결 해제를 승인된 테스트 캘린더로 확인한다. 실제 학생 캘린더로 시험하지 않는다.

### 사용자가 할 클라우드 작업

2026-10-28에 Google Cloud 항목(프로젝트·API·동의 화면·OAuth client)을 완료했다. 나머지는 각각 별도 승인 범위이며 값은 저장소·문서·로그에 남기지 않는다.

Google Calendar 연동:

- [x] Google Cloud Console에서 포탈용 프로젝트를 만들거나 고른다(포탈 운영 Google 계정의 "Stann Lumo Portal").
- [x] 그 프로젝트에서 Google Calendar API를 사용 설정한다.
- [x] OAuth 동의 화면(Google Auth Platform)을 구성한다(외부, 홈페이지 `https://portal.stann.kr`, 승인된 도메인 `stann.kr`, 개인정보처리방침 `https://portal.stann.kr/privacy`). scope는 `https://www.googleapis.com/auth/calendar.events`와 `https://www.googleapis.com/auth/calendar.calendarlist.readonly` 두 개다(`src/lib/calendar-sync/google.ts` `GOOGLE_CALENDAR_SCOPES`). email·profile scope는 쓰지 않는다.
- [ ] 게시 상태: 개인정보처리방침 링크가 없으면 "앱 게시"가 비활성이라 `/privacy`(로그인 없이 열림)를 배포한 뒤 링크를 등록하고 "프로덕션"으로 게시한다. 게시 전에는 관리자 계정을 테스트 사용자로 둔다. 참고: 게시 상태가 "테스트"이면 테스트 사용자로 관리자 Google 계정을 추가해야 하고, 이 상태에서 받은 refresh token은 짧게(약 7일) 만료될 수 있다. calendar scope는 민감한 scope라 "프로덕션" 게시에는 Google 검증이 필요할 수 있다. 연결 계정이 관리자 한 명뿐이므로 어느 상태로 둘지 콘솔 안내를 확인해 결정한다.
- [x] OAuth client ID를 "웹 애플리케이션" 유형으로 만들고 승인된 redirect URI에 `https://portal.stann.kr/api/calendar-connections/google/callback`을 정확히 넣는다(`wrangler.toml`의 `AUTH_URL` origin + 고정 경로). 로그인용 Google provider client와 섞지 않는다.
- [ ] Worker secret을 등록한다: `npx wrangler versions secret put GOOGLE_CALENDAR_CLIENT_ID --message <공백없는문구>`, `npx wrangler versions secret put GOOGLE_CALENDAR_CLIENT_SECRET --message <공백없는문구>`(값은 프롬프트로만 입력). 이 저장소는 Workers Builds가 version을 올리기만 하고 배포는 따로 하므로 `wrangler secret put`을 쓰지 않는다: 올라갔지만 배포되지 않은 version이 있으면 거부되고, 없으면 새 version을 바로 100% 배포한다. `versions secret put`은 secret이 든 version만 만들고 배포하지 않으며, 다음 Builds upload가 그 secret을 이어받는다(2026-11-09 VAPID 키 등록 때 확인).
- [ ] `EXTERNAL_CALENDAR_ENCRYPTION_KEY`는 위 사전 체크리스트의 기존 항목과 같은 secret이다. 아직 없으면 32-byte 무작위 key를 base64url로 만들어 한 번 등록한다. 이 key는 iCal 구독 URL과 함께 캘린더 연결 token·앱 암호도 복호화하므로, 교체하면 기존 구독이 끊기고 모든 연결이 "다시 연결 필요"가 된다.

iCloud 연동:

- [ ] 연결할 Apple ID에 2단계 인증을 켠다.
- [ ] appleid.apple.com → 로그인 및 보안 → 앱 암호에서 포탈용 앱 전용 암호를 만든다. 이 값은 Worker secret이 아니라 관리자 캘린더 동기화 화면에 Apple ID와 함께 입력하며, 포탈은 암호화해 저장한다. 앱 암호를 폐기하면 연결이 "다시 연결 필요"가 된다.

데이터베이스와 가이드:

- [x] 승인된 작업 창에서 export·checksum·Time Travel bookmark를 확보한 뒤 remote D1에 `0015 → 0016 → 0017 → 0018`을 적용한다(`npm run db:migrate:remote`, 위 전환 gate). 2026-10-28에 PR #8 출시와 함께 적용했다(Worker version `31fe3e75`).
- [x] 디깅 보드 플레이리스트(`0019_digging_playlists`, 새 table만 추가)를 포함한 version을 promotion하기 전에, 승인된 작업 창에서 export·checksum·Time Travel bookmark를 확보하고 remote D1에 `0019`를 적용한 뒤 `digging_playlists` schema·UNIQUE·FK와 기존 table row count를 확인한다. 디깅 화면이 이 table을 읽으므로 적용 전 코드를 올리면 디깅 화면이 실패한다. 기존 행은 바꾸지 않는다. 2026-10-29에 remote D1 `0019`를 적용하고 PR #10을 production에 배포했다(Worker version `172d7dc7`).
- [ ] 커뮤니티 믹스셋 링크·재생 시점 댓글(`0020_comment_time_markers`, `comments`에 nullable `time_marker_seconds`·CHECK `comments_time_marker_check`(NULL 또는 정수 0~86399)와 index `comments_post_created_idx`(`post_id`, `created_at`)만 추가)을 포함한 version을 promotion하기 전에, 승인된 작업 창에서 export·checksum·Time Travel bookmark를 확보하고 remote D1에 `0020`을 적용한 뒤 `PRAGMA table_info(comments)`·index·CHECK와 `comments` row count 불변을 확인한다. 댓글 조회·작성이 이 column을 읽으므로 적용 전 코드를 올리면 모든 게시물의 댓글 조회·작성이 실패한다. ADD COLUMN이라 table을 다시 만들지 않고 기존 행과 `comments` trigger는 그대로다. promotion 뒤 smoke는 믹스셋 상세 열기 같은 read-only로 하고, 쓰기 smoke는 별도 승인 뒤에 한다.
- [ ] 공용 가이드 seed를 만든다: `npx tsx scripts/guide-import/build.ts`(기본 입력 `.docs/goals/assignments-guide-calendar/guide-export`, 출력 `.wrangler/guide-import`). 스크립트는 D1·R2에 쓰지 않고 `seed.sql`·이미지 객체와 명령만 출력하는 `apply-local.sh`를 만든다. 로컬은 `sh .wrangler/guide-import/apply-local.sh`가 출력한 `--local` 명령을 확인한 뒤 직접 실행한다.
- [ ] remote seed(`wrangler d1 execute portal-db --remote --file=…/seed.sql`과 `wrangler r2 object put portal-storage/guide/<id> --remote …`)는 별도 승인 뒤 `0016` 적용 다음에 한 번만 실행한다. seed는 `INSERT OR IGNORE`라 포탈에서 고친 내용을 덮어쓰지 않지만, 포탈에서 지운 페이지는 다시 실행하면 되살아난다.

실시간 공동 편집(2026-11-01 준비, 2026-11-02 첫 배포 완료 — version 69b2648a, 로그인 후 smoke는 미확인):

- [ ] Workers Paid plan 여부와 Durable Objects 요금(요청·duration·SQLite 저장) 한도를 확인한다.
- [ ] 승인된 배포에서 `DOC_ROOMS` binding과 `[[migrations]] tag="v1-document-rooms"`(`new_sqlite_classes=["DocumentRoom"]`)가 `wrangler.toml`·`wrangler.scheduled.toml` 양쪽에 있는 version을 올린다. D1 migration과 새 secret은 없다(`AUTH_SECRET`은 이미 secret). DO class를 나중에 지우려면 `deleted_classes` migration이 필요하므로 가볍게 제거하지 않는다.
- [ ] 배포 후 smoke: 테스트 노트 하나를 두 창에서 열어 서로의 커서·입력이 보이는지, 학생 계정의 읽기 전용 수업 노트가 Stann 입력을 따라 바뀌고 학생은 고칠 수 없는지, 로그아웃 상태의 `POST /api/collab/token`이 401인지 확인한다. 추가로 다른 창이 편집하는 동안 이력 복원을 실행해 저장 전 입력이 revision으로 남고 두 창 모두 편집기가 다시 열리지 않은 채(입력 멈춤 없이) 복원본을 받는지, 겹친 입력이 있으면 "내 입력 유지/제거" 안내가 뜨는지, 휴지통 이동·되살림 뒤 열린 편집기가 같은 자리에서 잠겼다가 이어지는지, 한 탭에서 로그아웃하면 다른 탭 편집기가 약 150초 안에 거부·잠금되는지 확인한다. 실제 학생 데이터로 시험하지 않는다.

예약 동기화와 Google 변경 알림:

- [x] Cron Trigger: 원격 schedule `7 * * * *`가 2026-08-11부터 등록돼 있고 2026-10-30에 실행을 tail로 확인했다(오늘의 상태는 원격에서 다시 확인한다). `wrangler.toml`·`wrangler.scheduled.toml`은 의도적으로 `[triggers]`를 두지 않으므로 주기를 바꾸려면 승인된 범위에서 `wrangler triggers deploy`로 따로 적용한다. 같은 `scheduled` handler가 기존 예약 정리도 실행하므로 아래 "점검·예약 정리 Worker artifact"의 Cron 전제(`0011`·`0012`, private R2·staging lifecycle, legacy inventory, plan 한도·alert)를 함께 확인한다.
- [ ] Google 변경 알림 주소: 코드는 `AUTH_URL` origin + `/api/calendar-connections/google/notify`(https만)로 채널을 등록한다. 운영에서 이 주소로 채널이 등록되는 것은 매핑 저장·예약 동기화가 실행될 때이므로, 실시간 반영 Worker의 production 전환 자체를 별도 승인 항목으로 둔다. 확인 항목: Google 콘솔이 알림 받을 도메인의 소유 확인·등록을 요구하는지 전환 전에 확인한다.

### 웹앱 푸시 알림 전환 gate

1. 원격 D1에 `0024_push_subscriptions`·`0025_push_muted_categories`를 적용한다(새 표만 추가, 백업·bookmark 먼저). 코드보다 먼저 적용해도 기존 동작은 그대로다.
2. `node scripts/generate-vapid-keys.mjs`로 만든 키를 `npx wrangler versions secret put VAPID_PUBLIC_KEY --message <공백없는문구>`·`VAPID_PRIVATE_KEY`로 넣는다(환경마다 다른 키, 값은 기록에 남기지 않는다. `wrangler secret put`을 쓰지 않는 이유는 위 Google Calendar 연동의 secret 항목과 같다). secret이 없으면 알림 설정에 "켤 수 없습니다"만 보이고 다른 기능은 그대로다. 키를 바꾸면 모든 기기가 다시 켜야 한다.
3. 배포 뒤 승인된 기기에서 알림 켜기 → 테스트 알림 수신을 확인한다. iPhone은 홈 화면에 추가한 앱에서 확인한다.

### 목록 index·옛 session 전환 gate (2026-11-13)

1. 원격 D1에 `0027_list_query_indexes`를 적용한다(기존 표 5개에 index만 추가, 백업·bookmark 먼저). 코드와 순서가 무관하다: index가 없어도 동작은 같고 목록 조회만 느리다.
2. 이 version부터 비밀번호 지문이 없는 예전 session은 거부된다. 배포 직후 해당 기기는 로그인 화면으로 가므로, 학생에게 한 번 다시 로그인해야 할 수 있다고 미리 알린다.
3. `wrangler.scheduled.toml`은 `wrangler.toml`과 같은 placement·메일 binding을 가진다(일치를 테스트로 고정). scheduled 설정으로 version을 올릴 때만 적용되며, binding 변경이므로 code deploy와 따로 승인한다.
4. 개인정보처리방침의 "이메일 주소 전체는 다른 학생에게 보이지 않습니다"는 커뮤니티·댓글·Q&A 응답에서 타인 이메일을 뺀 수정과 같은 version이거나 그 뒤 version에서만 내보낸다. 배포일이 시행일(`src/app/privacy/page.tsx`의 `EFFECTIVE_DATE`)과 다르면 시행일을 배포일로 고친다.

### 학생별 가이드 열람 권한 전환 gate (2026-11-13)

1. 원격 D1에 `0028_guide_access`를 **코드보다 먼저** 적용한다(백업·bookmark 먼저). 새 표 두 개를 만들고, 그 시점에 가입을 마친 학생마다 `guide_access`에 `ALL` 행을 넣는다. 표 추가만이 아니라 운영 데이터를 쓰는 migration이므로 code deploy와 따로 승인받는다. 이전 코드는 새 표를 읽지 않아 먼저 적용해도 동작이 같다.
2. 순서를 바꾸면 안 된다. 새 코드가 표 없이 나가면 학생의 가이드 화면과 관리자의 학생 상세 · 개요가 오류가 된다(학생 메뉴에서는 가이드가 빠진다).
3. 적용 뒤 `SELECT mode, COUNT(*) FROM guide_access GROUP BY mode`와 가입을 마친 학생 수를 비교한다(read-only). migration과 code deploy 사이에 가입을 마친 학생은 행이 없어 닫힘으로 시작한다.
4. 배포 뒤 닫아 둘 학생은 학생 상세 · 개요의 "가이드" 구획에서 직접 닫는다. 새로 초대하는 학생은 닫힘으로 시작하므로 첫 수업 뒤에 열어 준다.
5. 되돌리기: 이전 코드로 되돌리면 모든 로그인 사용자가 다시 가이드 전체를 본다. 두 표는 남겨 두어도 이전 코드에 영향이 없다.

### 그룹레슨 전환 gate (2026-11-16)

1. 원격 D1에 `0029_lesson_groups`·`0030_group_note_retention`을 **코드보다 먼저** 적용한다(Time Travel bookmark 먼저). `0029`는 새 표 두 개와 `private_notes.group_id`(nullable)를, `0030`은 `document_tombstones.group_id`(nullable)를 더하고 `media_objects` UPDATE trigger 넷을 `0014`와 같은 순서로 다시 만든다. 기존 행은 바뀌지 않고, 이전 코드는 새 칸을 읽지 않으며 trigger는 계정 삭제 중(ERASING)에만 쓰는 전이 하나를 더 열 뿐이라 먼저 적용해도 동작이 같다.
2. 순서를 바꾸면 안 된다. 새 코드가 표 없이 나가면 노트 목록·학생 목록·일정 조회가 오류가 된다.
3. 적용 뒤 `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 2`와 `PRAGMA table_info(private_notes)`·`PRAGMA table_info(document_tombstones)`로 `group_id`를 확인한다(read-only).
4. 되돌리기: 이전 코드로 되돌려도 새 표·칸은 남겨 두면 된다. 그룹 노트가 있으면 이전 코드에서는 그 노트가 만든 사람의 개인 노트처럼 보이므로, 되돌리기 전에 그룹 노트를 휴지통으로 옮기거나 그대로 둘지 정한다.

### 그룹 캘린더 전환 gate (2026-11-16)

1. 원격 D1에 `0031_group_calendar`를 **코드보다 먼저** 적용한다(Time Travel bookmark 먼저, `0029`·`0030` 적용 뒤). `calendar_mappings`를 다시 만들며(`student_id` nullable, `group_id` 추가) 자식 표 세 개(`calendar_sync_links`·`calendar_remote_series`·`calendar_push_channels`)를 백업 표로 옮겼다가 되돌리고, `calendar_group_events` 표와 `calendar_events.group_event_id`를 더한다. 기존 행 값은 바뀌지 않는다. 이전 코드는 새 칸을 읽지 않으므로 먼저 적용해도 동작이 같다.
2. 적용 중 다른 동기화가 매핑을 쓰지 않게, 예약 동기화와 알림이 몰리는 시간을 피한다(재생성은 한 batch이고 lease 칸도 옮겨진다).
3. 적용 뒤 read-only로 `PRAGMA table_info(calendar_mappings)`(group_id), `SELECT COUNT(*) FROM calendar_sync_links`·`calendar_remote_series`·`calendar_push_channels`가 적용 전과 같은지, `PRAGMA foreign_key_check`가 비었는지, `__calendar_%_backup` 표가 없는지 본다.
4. 되돌리기: 이전 코드로 되돌리기 전에 그룹 캘린더 매핑을 모두 해제한다(이전 코드는 `student_id`가 빈 매핑을 다루지 못한다). 표·칸은 남겨 두면 된다.

### 학생 수강 종료 전환 gate (2026-11-18)

1. 원격 D1에 `0032_student_archive`를 **코드보다 먼저** 적용한다(Time Travel bookmark 먼저, `0031` 적용 뒤). `profiles`에 `account_status`(NOT NULL DEFAULT 'ACTIVE')와 `archived_at`(nullable)을 더하는 ALTER 두 개뿐이라 표를 다시 만들지 않고 FK·trigger·기존 행 값은 그대로다. 이전 코드는 새 칸을 읽지 않으므로 먼저 적용해도 동작이 같다(로그인 경계는 이미 칸이 있으면 ACTIVE만 통과시킨다).
2. 순서를 바꾸면 안 된다. 새 코드가 칸 없이 나가면 학생 목록·업무함·알림·캘린더 동기화 query가 오류가 된다.
3. 적용 뒤 read-only로 `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1`, `PRAGMA table_info(profiles)`(account_status·archived_at), `SELECT account_status, COUNT(*) FROM profiles GROUP BY 1`(모두 ACTIVE)을 본다.
4. 되돌리기: 이전 코드로 되돌리기 전에 수강 종료한 학생을 모두 복원할지 정한다. 이전 코드도 로그인·session 경계에서는 ARCHIVED를 막지만, 목록·선택지·알림·동기화에는 다시 보인다. 칸은 남겨 두면 된다.
5. 같은 배포의 학생 삭제(가입 전·기록 없는 학생만)는 migration이 없다. 운영 smoke에서 삭제를 누르지 않는다. 코드를 되돌려도 이미 삭제한 학생은 돌아오지 않는다(남는 것은 ERASED 영수증뿐이고 30일 뒤 id도 가려진다).

### 커뮤니티 댓글 답글 전환 gate (2026-11-19)

1. 원격 D1에 `0033_comment_replies`를 **코드보다 먼저** 적용한다(Time Travel bookmark 먼저, `0032` 적용 뒤). `comments`에 `parent_id`(nullable text)를 더하는 ALTER와 index 하나뿐이라 표를 다시 만들지 않고 FK·trigger·기존 행 값은 그대로다. 이전 코드는 새 칸을 읽지 않으므로 먼저 적용해도 동작이 같다.
2. 순서를 바꾸면 안 된다. 새 코드가 칸 없이 나가면 게시물 상세의 댓글 조회가 오류가 된다.
3. 적용 뒤 read-only로 `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1`, `PRAGMA table_info(comments)`(parent_id), `PRAGMA index_list(comments)`(comments_parent_idx), `SELECT COUNT(*) FROM comments WHERE parent_id IS NOT NULL`(0)을 본다.
4. 되돌리기: 이전 코드는 답글을 원 댓글처럼 평평하게(작성 순) 보인다. 지운 원 댓글 자리 표시는 없어지지만 답글 글은 그대로 남는다. 칸은 남겨 두면 된다.

### 게시물 읽음 전환 gate (2026-11-23)

1. 원격 D1에 `0034_post_reads`를 **코드보다 먼저** 적용한다(Time Travel bookmark 먼저, `0033` 적용 뒤). 새 표와 index를 만들 뿐 기존 표·trigger·행은 그대로이고, 이전 코드는 이 표를 읽지 않으므로 먼저 적용해도 동작이 같다.
2. 순서를 바꾸면 안 된다. 새 코드가 표 없이 나가면 관리자의 커뮤니티 목록·검색과 게시물 상세가 오류가 된다(학생의 읽음 기록 호출은 실패해도 화면에 영향이 없다).
3. 적용 뒤 read-only로 `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1`, `PRAGMA table_info(post_reads)`, `PRAGMA foreign_key_list(post_reads)`(posts·profiles CASCADE), `SELECT COUNT(*) FROM post_reads`(0)을 본다.
4. 되돌리기: 이전 코드는 이 표를 읽지도 쓰지도 않는다. 표는 남겨 두면 되고, 다시 올리면 그 사이 읽은 것은 빠진 채 이어서 쌓인다.
5. 개인정보처리방침에 게시물 읽음 항목을 더하고 시행일을 2026년 11월 23일로 바꿨다. 실제 반영일이 다르면 그날로 고친다.

### 과제 임시 저장 전환 gate (2026-11-23)

1. 원격 D1에 `0035_assignment_drafts`를 **코드보다 먼저** 적용한다(Time Travel bookmark 먼저, `0034` 적용 뒤). 새 표와 index를 만들 뿐 기존 표·trigger·행은 그대로이고, 이전 코드는 이 표를 읽지 않으므로 먼저 적용해도 동작이 같다.
2. 순서를 바꾸면 안 된다. 새 코드가 표 없이 나가면 학생 과제 목록(`getMyAssignmentTasks`)이 오류가 되고 계정 임시 저장은 "이 기기에만 저장됨"으로 남는다. 계정 삭제 batch도 이 표를 지우므로 실패한다.
3. 적용 뒤 read-only로 `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1`, `PRAGMA table_info(assignment_drafts)`, `PRAGMA foreign_key_list(assignment_drafts)`(profiles·assignment_tasks CASCADE), `SELECT COUNT(*) FROM assignment_drafts`(0)을 본다.
4. 되돌리기: 이전 코드는 이 표를 읽지도 쓰지도 않는다. 학생 글은 각 기기의 초안으로 남는다. 표는 남겨 두면 되고, 남은 사본은 다시 올렸을 때 이어서 쓰인다(제출보다 오래된 사본은 무시한다).
5. 개인정보처리방침에 과제 임시 저장 항목을 더했다(시행일은 2026년 11월 23일 그대로). 실제 반영일이 다르면 그날로 고친다.

### 시점 구간 gate (2026-11-25)

1. 원격 D1에 `0041_timestamp_ranges`를 **코드보다 먼저** 적용한다(Time Travel bookmark 먼저, `0040` 적용 뒤). `feedbacks`·`comments`에 nullable 칸과 CHECK를 하나씩 ADD COLUMN으로 더할 뿐 표 재구성·trigger 변경이 없고, 이전 코드는 새 칸을 읽거나 쓰지 않으므로 먼저 적용해도 동작이 같다(`db:check`가 이전 코드의 INSERT·UPDATE를 검사한다).
2. 순서를 바꾸면 안 된다. 새 코드가 칸 없이 나가면 과제 상세의 피드백 목록과 게시물 댓글 조회가 오류가 된다.
3. 적용 뒤 read-only로 `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1`, `PRAGMA table_info(feedbacks)`(time_marker_end), `PRAGMA table_info(comments)`(time_marker_end_seconds), 두 칸이 모두 NULL인지, `PRAGMA foreign_key_check`(빈 결과)를 본다.
4. 새 secret·binding·DO class 변경은 없다. 운영 smoke는 read-only로 한다.
5. 되돌리기(이전 코드로 돌아가면): 구간 피드백·댓글은 시작 한 점으로 보이고 끝은 칸에 남는다. 이전 코드로 구간 피드백의 시점을 끝 이후로 옮기거나 비우면 CHECK가 저장을 거절한다(오류로 끝나고 행은 바뀌지 않는다). 그런 피드백은 새 코드로 다시 올린 뒤 고치면 된다. 수업 노트의 `[a~b]` 글자는 꾸밈 없는 글자로 남는다.
6. 새 개인정보 항목은 없다(이미 있는 재생 시점에 끝 시점 하나를 더할 뿐이다).

### 노트 학생 열람 gate (2026-11-27)

1. 원격 D1에 `0044_note_views`를 **코드보다 먼저** 적용한다(Time Travel bookmark 먼저, `0043` 적용 뒤). 새 표 하나와 index뿐이라 기존 표·trigger는 그대로이고 이전 코드는 이 표를 읽지 않는다.
2. 순서를 바꾸면 안 된다. 새 코드가 표 없이 나가면 관리자 노트 문서·전체 노트·학생 상세 노트가 오류가 된다(학생 기록은 실패를 무시한다).
3. 적용 뒤 read-only로 `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1`, `PRAGMA table_info(note_views)`, `PRAGMA foreign_key_list(note_views)`, `SELECT COUNT(*) FROM note_views`(0), `PRAGMA foreign_key_check`(빈 결과)를 본다.
4. 새 secret·binding·DO class 변경은 없다. 운영 smoke는 read-only로 한다.
5. 되돌리기(이전 코드로 돌아가면): 열람은 더 남지 않고 표의 행은 그대로 남는다. 표는 다른 표에서 참조하지 않는다.
6. 새 개인정보 항목: 학생이 노트를 마지막으로 연 시각(관리자만 보고, 노트·계정 삭제 때 함께 지운다). `/privacy`의 수집 항목에 "노트 열람"을 더했다.

### 마감 없음·날짜별 메모 gate (2026-11-27)

1. 원격 D1에 `0042_assignment_no_due`, `0043_dated_instructor_memos`를 **코드보다 먼저** 순서대로 적용한다(Time Travel bookmark 먼저, `0041` 적용 뒤). 둘 다 ADD COLUMN(기본값·CHECK)과 index뿐이라 표 재구성·trigger 변경이 없다. 이전 코드의 INSERT·UPDATE가 그대로 되는지 `db:check`가 검사한다(`has_due`는 기본 1, `memo_date`는 NULL). `0043`은 학생 메모 unique index를 지우고 좁혀 다시 만든다. 기존 행은 모두 `memo_date` NULL이라 같은 범위다.
2. 순서를 바꾸면 안 된다. 새 코드가 칸 없이 나가면 정기 과제 조회·회차 생성과 학생 상세 개요(날짜 메모)가 오류가 된다.
3. 적용 뒤 read-only로 `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 2`, `PRAGMA table_info(assignment_recurrences)`(has_due), `PRAGMA table_info(instructor_memos)`(memo_date), `PRAGMA index_list(instructor_memos)`, `SELECT COUNT(*) FROM assignment_recurrences WHERE has_due <> 1`(0), `SELECT COUNT(*) FROM instructor_memos WHERE memo_date IS NOT NULL`(0), `PRAGMA foreign_key_check`(빈 결과)를 본다.
4. 새 secret·binding·DO class 변경은 없다. 운영 smoke는 read-only로 한다.
5. 되돌리기(이전 코드로 돌아가면): 마감 없는 정기 규칙은 23:59 마감 규칙으로 보이고 다음 회차부터 23:59 마감으로 생긴다(이미 생긴 회차는 마감 없음 그대로). 날짜 메모는 보이지 않고 행으로 남는다. 다만 이전 코드는 학생 메모를 `student_id = ? AND note_id IS NULL`로 찾으므로, 날짜 메모가 있는 학생의 개요 "학생 메모"에 날짜 메모 하나가 보이거나 그 행을 고칠 수 있다. 되돌릴 때는 학생 메모를 고치지 말고 바로 다시 올린다. 확인함 제출을 학생이 고칠 수 있게 된 것은 코드만의 변경이다.
6. 새 개인정보 항목은 없다(관리자 수업 메모에 날짜 하나를 더할 뿐, 학생 화면에 보이지 않는다).

### 남은 흐름 보완 gate (2026-11-25)

1. 원격 D1에 `0039_remaining_flows`, `0040_guide_collab_lifecycle`을 차례로 **코드보다 먼저** 적용한다(Time Travel bookmark 먼저, `0038` 적용 뒤). 새 표 두 개와 nullable 칸 셋, 기본값이 있는 칸 하나를 더할 뿐 표 재구성·trigger 변경이 없고, 이전 코드는 새 칸·표를 읽지 않으며 가이드 INSERT·UPDATE는 `collab_lifecycle` 기본값을 받으므로 먼저 적용해도 동작이 같다(`db:check`가 이전 코드의 INSERT·UPDATE를 검사한다).
2. 순서를 바꾸면 안 된다. 새 코드가 칸·표 없이 나가면 가이드 목록·편집·Q&A 상세·그룹 목록이 오류가 된다.
3. 적용 뒤 read-only로 `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 2`, `PRAGMA table_info(guide_pages)`(deleted_at·deleted_by_id·collab_lifecycle), `PRAGMA table_info(lesson_groups)`(dissolved_at), `SELECT COUNT(*) FROM guide_page_revisions`·`qna_reply_revisions`(0), `SELECT COUNT(*) FROM guide_pages WHERE collab_lifecycle <> 0`(0), `PRAGMA foreign_key_check`(빈 결과)를 본다.
4. 새 secret·binding·DO class 변경은 없다. 운영 smoke는 read-only로 한다.
5. 되돌리기(이전 코드로 돌아가면):
   - 휴지통에 넣은 가이드가 이전 코드에서 다시 보이고, 이전 코드의 가이드 삭제는 바로 지우는 영구 삭제다. 가이드 이력·Q&A 고친 기록은 표에 남지만 보이지 않는다(Q&A는 원래 글이 보인다). 다시 올리면 그대로 이어진다.
   - 이전 가이드 편집기는 세대를 보내지 않지만 이전 코드의 저장은 `collab_lifecycle`을 보지 않으므로 칸은 해롭지 않다. 다시 올리면 토큰 route가 세대가 뒤처진 room을 D1 본문으로 맞춘다.
   - 게시물 저장·복원 영수증은 V4(채널 포함)라 이전 코드가 새 영수증을 다시 처리하지 못한다. 같은 요청의 재전송이 드물게 충돌로 끝날 수 있고, 다시 저장하면 된다.
   - 해제 표시(`dissolved_at`)만 남은 그룹은 이전 코드에서 멤버 없는 그룹으로 다시 보인다.
6. 개인정보처리방침의 레슨 기록 항목에 고친 질문·답글과 고치기 전 글을 더하고 시행일을 2026년 11월 25일로 바꿨다. 실제 반영일이 다르면 그날로 고친다.

### 과제 완료·디깅 피드백 gate (2026-11-23)

1. 적용 전 read-only로 `SELECT COUNT(*) FROM digging_playlists`를 적어 둔다. 원격 D1에 `0038_flow_gaps`를 **코드보다 먼저** 적용한다(Time Travel bookmark 먼저, `0037` 적용 뒤). 새 표 두 개와 nullable 칸 셋을 더하고, `digging_playlists`는 `dug_on`(NOT NULL, 기본값 오늘 KST 날짜)을 더하려고 `PRAGMA defer_foreign_keys`로 재구성한다(다른 표가 이 표를 참조하지 않는다). 이전 코드는 칸 이름을 명시해 쓰고 `dug_on`을 모르는 플레이리스트 INSERT는 기본값을 받으므로 먼저 적용해도 동작이 같다(`db:check`가 이전 코드의 INSERT를 검사한다).
2. 순서를 바꾸면 안 된다. 새 코드가 칸·표 없이 나가면 과제 목록·디깅·댓글 화면이 오류가 된다.
3. 적용 뒤 read-only로 `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1`, `PRAGMA table_info(digging_playlists)`(dug_on), 재구성 뒤 `digging_playlists` 행 수(적용 전과 같음), `SELECT COUNT(*) FROM digging_playlists WHERE length(dug_on) <> 10`(0), `PRAGMA foreign_key_check`(빈 결과)를 본다.
4. 새 secret·binding은 없다. 운영 smoke는 read-only로 한다.
5. 되돌리기: 이전 코드는 새 표·칸을 읽지 않는다. 남겨 두면 되고, 다시 올리면 완료·피드백·디깅한 날이 그대로 보인다.
6. 개인정보처리방침의 레슨 기록 항목에 디깅 피드백을 더했다(시행일은 2026년 11월 23일 그대로).

### 알림 보내기 gate (2026-11-23)

1. 원격 D1에 `0037_push_notices`를 **코드보다 먼저** 적용한다(Time Travel bookmark 먼저, `0036` 적용 뒤). 새 표 세 개와 index만 만들고 기존 표·행은 그대로이며, 이전 코드는 이 표를 읽지 않으므로 먼저 적용해도 동작이 같다.
2. 순서를 바꾸면 안 된다. 새 코드가 표 없이 나가면 커뮤니티(관리자)·학생 홈·게시물 읽음 칸이 오류가 된다.
3. 적용 뒤 read-only로 `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1`, `PRAGMA table_info(push_notices)`, `PRAGMA foreign_key_list(push_notice_recipients)`, 세 표의 `COUNT(*)`(0)를 본다.
4. 새 secret·binding은 없다(기존 VAPID secret으로 보낸다). 운영 smoke는 read-only로 하고 실제 학생에게 알림을 보내지 않는다.
5. 되돌리기: 이전 코드는 세 표를 읽지 않는다. 표는 남겨 두면 되고, 다시 올리면 보낸 알림·읽음이 그대로 보인다.
6. 개인정보처리방침에 알림 읽음 항목을 더했다(시행일은 2026년 11월 23일 그대로).

### 노트 읽기 전용 전환 gate (2026-11-23)

1. 원격 D1에 `0036_note_read_only`를 **코드보다 먼저** 적용한다(Time Travel bookmark 먼저, `0035` 적용 뒤). 칸 두 개를 기본값과 함께 더할 뿐 표 rebuild·trigger 변경이 없고, 이전 코드는 이 칸을 읽거나 쓰지 않으므로(버전 INSERT는 칸 이름을 명시한다) 먼저 적용해도 동작이 같다.
2. 순서를 바꾸면 안 된다. 새 코드가 칸 없이 나가면 노트 읽기·저장·캘린더·공동 편집 토큰이 오류가 된다.
3. 적용 뒤 read-only로 `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1`, `PRAGMA table_info(private_notes)`(`student_read_only` NOT NULL 기본 0), `PRAGMA table_info(private_note_revisions)`(`contributor_ids`), `SELECT COUNT(*) FROM private_notes WHERE student_read_only <> 0`(0)을 본다.
4. DO class·migration 변경은 없다(`DocumentRoom`에 내부 경로 `/contributors`·`/downgrade`가 생기고 room 저장소 `room_blob`에 key `contributors`가 더해질 뿐이다). code deploy만으로 반영된다.
5. 되돌리기: 이전 코드는 두 칸을 무시한다. 읽기 전용으로 둔 노트는 이전 코드에서 다시 함께 쓰기가 되고, 다시 올리면 설정이 그대로 돌아온다.

### 가입 링크 메일 gate

- `wrangler.toml`의 `[[send_email]] name = "EMAIL"` binding이 필요하다(secret 없음). Workers Paid 플랜에서만 임의 주소로 보낸다.
- 배포 전 Cloudflare Email Service → Email Sending에 `portal.stann.kr`을 발송 도메인으로 등록하고 `cf-bounce.portal.stann.kr`(MX·SPF)·`cf-bounce._domainkey.portal.stann.kr`(DKIM)·`_dmarc.portal.stann.kr`이 검증됐는지 본다. apex `stann.kr`의 MX·SPF·`_dmarc`(iCloud 메일)는 바꾸지 않는다.
- 등록 전이거나 발송이 실패하면 화면이 "보내지 못했습니다"와 링크를 보여 주므로 학생 생성은 막히지 않는다.

### 실시간 공동 편집 전환 gate

노트·가이드·게시물·Q&A 편집기는 `DOC_ROOMS` 없이도 혼자 모드(기기 보관, 이 탭이 저장)로 열리지만 공동 편집·실시간 보기는 binding이 있어야 동작한다. DO class 생성은 code deploy와 별도 승인 범위다.

1. `wrangler.toml`과 `wrangler.scheduled.toml`이 같은 `DOC_ROOMS` binding과 `v1-document-rooms` migration을 가지는지 확인한다(둘 중 하나에서 빠지면 그 Worker 이름으로 올린 version이 class를 잃는다).
2. **DO migration은 `wrangler deploy`로만 적용된다.** Cloudflare 문서(Durable Objects migrations: "lifecycle changes can only be applied via `wrangler deploy`", gradual deployments: 대기 중 migration은 `wrangler deploy`로 적용)에 따라 `wrangler versions upload` → `versions deploy`(Workers Builds의 version·점진 배포) 경로로는 `v1-document-rooms`를 만들 수 없다. 로컬 `npm run build:scheduled`(`versions upload --dry-run`)는 통과하지만 이 제한을 검사하지 않는다(2026-11-01 확인). 실제 첫 배포는 2026-11-02 승인된 범위에서 `wrangler deploy`(`wrangler.toml`, 100% 즉시, 점진 배포 아님, version 69b2648a)로 했고, 그 뒤 배포는 기존 version 경로로 돌아왔다. 새 DO migration이 생기면 같은 방식으로 한다. Workers Paid plan과 DO 요금 한도를 확인한다.
3. 롤백: 코드는 이전 version으로 되돌릴 수 있지만 만들어진 DO class를 지우려면 `deleted_classes` migration이 필요하다. room 저장소는 문서의 원본이 아니라 작업본이고 원본은 D1이므로, 문제가 있으면 이전 version으로 되돌리고 class는 남겨 둔다.
4. 배포 직후 smoke는 아래 "배포 후 확인"의 공동 편집 항목을 따른다.

### 비호환 migration 전환 gate

`0010`의 문서 trigger와 새 애플리케이션은 이전 Worker와 양방향 호환되지 않는다. 이전·신규 Worker를 동시에 받는 gradual traffic split을 사용하지 않는다.

1. 원격 migration 적용 목록과 D1 schema·foreign key 무결성을 읽기 전용으로 확인한다.
2. maintenance 진입 전에 full schema+data export와 checksum, D1 Time Travel bookmark를 확보하고 격리 D1에서 **실제 pending 전체 범위**의 restore·migration rehearsal을 통과한다. 이 사본은 rehearsal 입력이며 최종 rollback 기준점은 아니다.
3. maintenance와 target Worker를 upload-only로 준비해 immutable version ID·tag·binding을 기록하고, Workers Builds 자동 promotion과 별도 Cron·queue 등 모든 writer를 중지한다.
4. 쓰기를 거부하는 정확한 maintenance version ID를 100% 적용한다. version metadata 일치, app·asset·API `503`, old/new split 0%를 확인한다.
5. 기존 Worker invocation이 끝날 drain window를 둔 뒤 핵심 row count와 write watermark가 더 이상 변하지 않는지 확인한다.
6. write fence 뒤 full schema+data export를 다시 만들고 checksum과 새 D1 Time Travel bookmark를 기록한다. 이 post-fence 사본만 실제 migration의 rollback 기준점으로 사용한다.
7. 실제 pending migration을 순서대로 적용하고 즉시 schema·trigger·foreign key·핵심 row count를 검증한다.
8. 대상 Worker를 schema smoke 뒤 100% 단일 전환하고 즉시 admin/student 로그인, 게시물·Q&A 생성·복원·purge, media와 계정 삭제 smoke를 수행한다.
9. smoke가 실패하면 보존한 maintenance version ID를 다시 100% 적용하고, 통과하면 작업 창을 종료한다.

maintenance 전에 만든 export/bookmark만으로 복구하면 backup과 write fence 사이의 정상 쓰기를 잃을 수 있다. 장애 시 이전 Worker만 되돌리면 새 schema와도 맞지 않으므로, 쓰기를 계속 차단한 상태에서 post-fence 기준점으로 Worker와 D1을 함께 복구하는 절차가 필요하다.

### R2 private media gate

신규 Q&A 첨부는 application 권한을 확인하는 private delivery가 전제다. 다음 조건이 하나라도 준비되지 않으면 `0011` 대상 Worker를 production에 promotion하지 않는다.

- 신규 managed media용 private bucket을 기존 공개 bucket과 분리하거나, 기존 URL을 registry로 backfill하고 인증 proxy URL로 rewrite한 뒤 public access를 끈다. 단일 bucket의 public access를 유지하면 신규 Q&A 권한을 우회하고, 바로 끄면 기존 URL 첨부가 깨진다.
- bucket CORS는 정확한 portal origin, `PUT`, `Content-Type`, `If-None-Match`만 허용하고 실제 browser preflight와 one-shot PUT을 확인한다.
- `media-upload/` staging prefix에 최대 2일 lifecycle을 적용한다. 만료 직전 시작한 PUT이나 연결 종료 뒤의 remote commit은 application outbox만으로 완전히 회수할 수 없으므로 bucket lifecycle이 최종 안전망이다.
- 만료 registry와 삭제 outbox를 주기적으로 실행하고 backlog·최종 실패를 알리는 scheduler/alert 또는 동등한 운영 절차를 준비한다. 현재 관리자 cleanup control과 사용자 mutation의 bounded retry만으로는 무트래픽 상태의 자동 수렴을 보장하지 않는다.
- final prefix inventory를 registry와 주기적으로 대조한다. `DELETED` 또는 삭제 대기 registry인데 실제 object가 남은 경우 새 repair 작업으로 재삭제해야 한다. Copy 요청은 10분 client timeout, 15분 DB lease, lease 만료 뒤 1시간 recovery grace를 사용하지만, 원격 side effect가 grace 뒤 commit되지 않는다는 강한 storage fence는 아니므로 이 reconciliation을 생략하지 않는다.
- 기존 URL은 승인된 HTTPS origin과 prefix만 inventory한다. trusted legacy R2 key는 backfill 또는 수동 검토 대상으로 분류하고, 외부 URL은 R2 삭제 대상으로 추정하지 않는다.

### 계정 개인정보 수명주기 gate

`0012`는 학생 본인 삭제 job, 기기 정리 digest와 opaque 캘린더 token을 추가한다. 다음 조건을 갖추기 전에는 계정 삭제 기능이 포함된 Worker를 production에 promotion하지 않는다.

- `/api/account-cleanup/status`는 request body와 token digest를 access log에 남기지 않고, same-origin POST·body 상한에 더해 edge rate limit 또는 동등한 abuse 방어를 적용한다. 미등록·활성 digest는 모두 같은 `NO_ACTION` 응답을 사용한다.
- 첫 production 전환에서는 `ACCOUNT_DELETION_ENABLED=false`를 유지한다. 기존 학생 기기가 새 cleanup token을 등록한 adoption 기간과 scheduler 정상 실행을 확인한 뒤 별도 version에서만 `true`로 바꾼다. UI를 숨기는 것과 server action 거부를 함께 유지한다.
- media deletion outbox와 30일이 지난 account raw-ID erasure를 주기적으로 실행하고 backlog·실패를 경보한다. 관리자 수동 control은 비상 수렴 경로이며 scheduler를 대체하지 않는다.
- 신규 캘린더 URL은 `/api/calendar/feed?token=…` 형태만 발급한다. 기존 v1 URL은 active profile이 없으면 거부하지만 외부 calendar client와 과거 log에 이미 복사된 raw ID 자체는 회수할 수 없음을 운영 기록에 남긴다.
- 삭제 smoke는 기존 session endpoint와 read/write/upload 거부, 재로그인 거부, 다른 학생 데이터 불변, persistent-token 현재 기기의 직접 정리, cleanup token quota가 가득 찬 경우와 storage-unavailable memory-only 경로의 삭제 성공·수동 정리 안내, 사전 등록된 오프라인 기기의 재접속 정리, 30일 안의 subject ID 재사용 거부, 30일 경계 전후 aliasing과 second-run no-op을 확인한다.
- 계정에 연결된 managed media는 DB 원문 삭제와 함께 outbox에 들어가지만 R2 물리 삭제는 비동기다. UI와 운영 응답은 outbox가 남아 있는 동안 저장소 삭제 완료를 주장하지 않는다.
- 기존 게시물·Q&A URL이 trusted R2 object를 가리키면 계정 삭제 전에 key를 registry로 backfill하거나 별도 deletion inventory에 보존한다. URL 원문부터 지우면 object key를 복원할 수 없으므로 legacy inventory 없이 계정 삭제 기능을 활성화하지 않는다.

## 점검·예약 정리 Worker artifact

두 별도 설정은 maintenance와 예약 정리 artifact를 독립적으로 검증하는 진입점을 제공한다.

```bash
npm run build:maintenance
npm run build:scheduled
```

- `wrangler.maintenance.toml`은 동일한 `portal` 서비스의 점검용 version을 만든다. D1, R2, asset, application route와 Cron trigger를 포함하지 않는다.
- `wrangler.scheduled.toml`은 OpenNext fetch를 유지하면서 `scheduled` handler를 추가한다. D1과 R2 binding은 event 환경에서 직접 주입하며 request AsyncLocalStorage에 의존하지 않는다.
- scheduled 설정은 source-controlled `[triggers]`와 route를 의도적으로 포함하지 않는다. 따라서 dry-run 또는 upload-only만으로 production Cron이 시작되지 않으며, 승인된 전환 뒤 `wrangler triggers deploy`로 원격 trigger를 별도 적용한다.
- 예약 정리는 계정 raw-ID alias, 만료 media enqueue, 기존 R2 deletion outbox, final prefix inventory reconciliation을 제한된 순차 batch로 처리한다. inventory cursor는 R2 내부 운영 key에만 두며, registry가 없거나 `PENDING_DELETE`·`DELETED`인 managed final object만 재삭제한다. 로그에는 고정된 상태와 집계만 남긴다.
- target entry는 `/api/account-cleanup/status`의 body를 읽기 전에 `ACCOUNT_CLEANUP_RATE_LIMITER`를 호출한다. 동일 Cloudflare 위치의 client address별 분당 30회를 넘으면 `429`, binding 오류면 `503`과 `no-store`로 닫는다.

production Cron을 활성화하기 전에는 Workers plan의 Cron CPU 한도, 실행 주기, log 보존, backlog·실패 alert를 확인한다. `0011`·`0012` migration, private R2·staging lifecycle, legacy inventory가 준비되기 전에 trigger를 추가하지 않는다.

production target config는 Workers Logs와 invocation log를 활성화한다. Cron 주기는 원격 설정에서 확인하고 변경 전 plan의 실행 한도와 예상 부하를 검토한다. trigger가 존재한다는 사실 외에 활성 target version의 실제 실행과 account/media backlog·reconciliation failure를 확인해야 한다. `partial_failure`는 invocation error로 승격되므로 운영 알림은 이 error와 반복 `retry`/backlog를 함께 감시한다.

### 비호환 migration의 immutable version 전환

아래 명령은 승인된 작업 창에서만 실행한다. upload와 100% 전환을 분리하고 version ID를 운영 기록에 보존한다.

```bash
# 점검 version upload-only
npx wrangler versions upload \
  --config wrangler.maintenance.toml \
  --keep-vars \
  --tag "$MAINTENANCE_TAG" \
  --message "migration maintenance fence"

# target application + scheduled handler build와 upload-only
npm run build:worker
npx opennextjs-cloudflare upload \
  --config wrangler.scheduled.toml \
  -- \
  --keep-vars \
  --tag "$TARGET_TAG" \
  --message "schema-compatible target"

# immutable version 확인
npx wrangler versions list --name portal --json
npx wrangler deployments status --name portal --json

# 작업 창 진입과 target 전환은 각각 단일 version 100%
npx wrangler versions deploy "${MAINTENANCE_VERSION_ID}@100%" --name portal -y
npx wrangler versions deploy "${TARGET_VERSION_ID}@100%" --name portal -y
```

점검 version은 `GET`·`HEAD /__portal/maintenance/healthz`와 `readyz`만 `200`으로 응답하고, 나머지 application·asset·API 요청은 method와 무관하게 `503`으로 차단한다. `readyz`의 `applicationReady`는 항상 `false`다. 운영 probe는 HTTP status만 보지 않고 version metadata의 ID와 tag가 비어 있지 않으며 업로드 직후 기록한 maintenance version과 정확히 일치할 때만 준비 완료로 판정한다. migration 작업 중 old/new gradual split, bare `wrangler rollback`, `wrangler deploy`와 자동 promotion을 사용하지 않는다. target 장애 시 점검 version ID를 다시 100% 적용하고 D1·R2 상태를 확인한 뒤 forward-fix한다. Worker version 전환만으로 database나 object storage는 복구되지 않는다.

## 로컬 검증

```bash
npm run quality
npm run build:maintenance
npm run build:scheduled
```

`db:check`는 메모리 SQLite에서 SQL·Drizzle metadata·현재 schema를 비교하며 local·remote D1을 변경하지 않는다.

## D1 migration

Local:

```bash
npm run db:migrate
```

Remote:

```bash
npm run db:migrate:remote
```

Remote migration은 production 데이터에 영향을 줄 수 있으므로 별도 승인 후 실행한다.

## 배포

일반 feature/fix 배포의 기준 경로는 Cloudflare Workers Builds다. feature/fix branch는 `dev`로 통합하고, 검증된 `dev` push는 분리된 development Worker, 명시적으로 승인된 `main` push는 production Worker를 배포해야 한다. 현재 저장소에서는 development Worker와 branch trigger를 확인할 수 없으므로 이 경로는 아직 활성화됐다고 주장하지 않는다.

아래 수동 명령은 중앙 배포 경로의 대체 수단이 아니다. schema와 양방향 호환되는 application 변경을 승인된 운영 복구·전환 작업에서 직접 배포해야 할 때만 사용한다.

```bash
npx opennextjs-cloudflare deploy
```

비호환 migration, 점검 전환 또는 scheduled entry 활성화에는 이 명령을 사용하지 않고 위의 upload-only·immutable version 절차를 따른다.

## 배포 후 확인

- `/login` 접속과 credentials login 확인.
- admin dashboard redirect 확인.
- student dashboard redirect 확인.
- Q&A/community 기본 flow 확인.
- calendar feed route 확인.
- 캘린더 v2 token 회전, token-only URL과 이전 token 거부 확인.
- 학생 본인 계정 삭제 뒤 기존 session·로그인 거부, persistent-token 현재 기기 정리, memory-only 경로의 수동 정리 안내, 사전 등록된 다른 기기의 상태 동기화와 다른 학생 데이터 보존 확인.
- 30일 경계 fixture에서 account raw-ID alias 작업과 재실행 no-op 확인.
- 게시물 오디오와 Q&A 첨부의 staging PUT, 완료 검증, owner preview와 문서 첨부 확인.
- 다른 학생이 Q&A media ID와 direct object key를 알아도 읽지 못하는지 확인.
- `Range`, ETag 불일치, 휴지통 audience, purge 뒤 outbox·R2 삭제와 실패 재시도 확인.
- 관리자 과제 출제(믹스셋·글·둘 다)와 학생 제출·수정, 학생 자유 제출(링크·글·둘 다)의 제출·피드백 전 수정·삭제, 글 제출 피드백, 정기 과제 회차 생성과 다른 학생 과제 접근 거부 확인.
- 커뮤니티 믹스셋: 오디오 글의 기존 재생, 링크 글(YouTube·SoundCloud 트랙·세트)의 게시·링크 수정과 상세·목록 플레이어, 재생 시점 댓글의 현재 위치 채우기·직접 입력·누르면 그 위치로 이동, 다른 게시판·매체 없는 글의 시점 거부 확인(쓰기는 별도 승인).
- 디깅 보드 플레이리스트: Beatport 공유 링크 등록(새 탭 열기)·SoundCloud 세트 등록(제목 자동·페이지 안 재생)·링크/제목/메모 수정·삭제, 다른 학생 목록 접근 거부와 관리자 플레이리스트 편집·트랙 읽기 전용 확인.
- 가이드 목록·페이지·이미지 표시, 관리자 편집·순서 변경, 학생 구간 질문이 그 학생과 관리자에게만 보이는지 확인.
- 공동 편집: 테스트 노트를 두 창에서 열어 커서·입력 동기화와 저장(수정 이력 한 번에 하나), 학생 계정 읽기 전용 실시간 보기(쓰기 불가), 로그아웃 상태 `POST /api/collab/token` 401(다른 탭은 약 150초 안에 거부·잠금), 다른 창이 편집 중일 때의 이력 복원(저장 전 입력은 revision으로 보존, 두 창 모두 편집기 유지·입력 멈춤 없이 복원본 반영, 겹친 입력은 유지/제거 안내), 휴지통 이동 뒤 열린 편집기의 제자리 잠금과 되살림 뒤 이어서 편집, 이전 초안 보관함(`/dashboard/drafts`) 표시 확인(쓰기는 별도 승인, 테스트 데이터만).
- 테스트용 Google·iCloud 캘린더로 연결, 학생 매핑, 포탈 레슨·일정 생성·이동·삭제의 외부 반영, 외부 생성·이동·삭제의 포탈 반영, 연결 해제 확인.

## D1 백업과 복구 rehearsal

원격 export와 restore는 운영 데이터·cloud resource를 다루므로 승인된 작업 창에서만 실행한다. 배포 또는 migration 전에는 시각이 포함된 파일명으로 schema와 data를 함께 export한다.

```bash
npx wrangler d1 export portal-db --remote --output portal-db-YYYYMMDD-HHMM.sql
shasum -a 256 portal-db-YYYYMMDD-HHMM.sql > portal-db-YYYYMMDD-HHMM.sql.sha256
```

Export 파일은 저장소에 commit하지 않고 접근 제한·암호화·retention이 적용된 백업 위치로 옮긴다. 생성 직후 파일이 비어 있지 않은지, checksum이 다시 일치하는지, schema와 핵심 table 구문이 포함됐는지 확인한다.

복구는 production database에 바로 실행하지 않는다. 승인된 격리 D1 database를 준비한 뒤 export를 적용하고 로그인, 사용자 수, 노트·게시물·Q&A 표본, foreign key 무결성을 확인한다.

```bash
npx wrangler d1 execute RECOVERY_DATABASE --remote --file portal-db-YYYYMMDD-HHMM.sql
```

최소 분기마다 restore rehearsal을 수행하고 export 시각, checksum, 대상 격리 database, 검증 결과와 소요 시간을 비공개 운영 기록에 남긴다. R2 object는 D1 export에 포함되지 않으므로 media registry/outbox와 실제 object inventory를 대조한다. 첫 managed media write 뒤 D1만 과거로 복구하면 R2와 식별자가 어긋날 수 있으므로 forward-fix 또는 D1/R2 reconciliation을 포함해야 한다.

## 주의사항

- secret 실값은 공개 문서와 git history에 기록하지 않는다.
- D1/R2 binding 이름은 문서화 가능하지만 token/account secret은 문서화하지 않는다.
- push, remote migration, production deploy는 별도 승인 후 진행한다.
- 원격 export, 격리 database 생성·restore rehearsal도 별도 승인 후 진행한다.
