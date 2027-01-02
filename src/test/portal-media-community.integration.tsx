import assert from "node:assert/strict";
import { test } from "node:test";
import { act, createRef } from "react";
import { defaultCommunityBoardType } from "@/components/community/default-board";
import {
  AppSidebar, browser, VideoPlayer, type PlaybackController, PostDetailClient, PushNoticeCards, playerStore,
  PersistentPlayerHost, MixsetFeedbackCard, CommentForm, AssignmentDetailClient, CommunityClient,
  routerRefreshes, postReadCalls, postViewCalls, remindCalls, noticeReadCalls, settle, render, button, press, fill,
  inputValue, bindPortalMocks, portalMocks,
} from "./portal-interaction-fixture";

let {
  saveComment, removeComment, trashPost, loadCommunityPage, togglePin,
} = portalMocks;
bindPortalMocks({
  saveComment: { get: () => saveComment, set: (value) => { saveComment = value; } },
  removeComment: { get: () => removeComment, set: (value) => { removeComment = value; } },
  trashPost: { get: () => trashPost, set: (value) => { trashPost = value; } },
  loadCommunityPage: { get: () => loadCommunityPage, set: (value) => { loadCommunityPage = value; } },
  togglePin: { get: () => togglePin, set: (value) => { togglePin = value; } },
});

test("media source and queued or repeated feedback seeks use the HTML media contract", async (context) => {
  const url = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";
  const root = await render(context, <VideoPlayer url={url} seekRequest={{ seconds: 90 }} />);
  const video = browser.document.querySelector("video");
  assert.ok(video);
  assert.equal(video.src, url);
  assert.equal(video.controls, true);
  assert.equal(video.currentTime, 0, "seek waits until metadata is ready");
  await act(async () => { video.dispatchEvent(new browser.Event("loadedmetadata")); });
  assert.equal(video.currentTime, 90);
  video.currentTime = 105;
  await act(async () => { root.render(<VideoPlayer url={url} seekRequest={{ seconds: 90 }} />); });
  assert.equal(video.currentTime, 90, "the same timestamp can be requested again");
  await act(async () => { video.dispatchEvent(new browser.Event("error")); });
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /원본 링크/);
  assert.equal(browser.document.querySelector('a[target="_blank"]')?.getAttribute("href"), url);

  const { RecordingDock } = await import("@/components/lesson/RecordingDock");
  const note = createRef<HTMLDivElement>();
  const dock = (offset: number) => <><div ref={note}>
    <a href={`${url}&t=${offset}`}>수업 링크</a><button data-lesson-seconds="90">시점</button>
  </div><RecordingDock rootRef={note} /></>;
  await act(async () => root.render(dock(15)));
  await press("시점");
  const first = browser.document.querySelector("video");
  assert.ok(first);
  await act(async () => { first.dispatchEvent(new browser.Event("loadedmetadata")); });
  assert.equal(first.currentTime, 105);
  await act(async () => root.render(dock(30)));
  await settle();
  const replacement = browser.document.querySelector("video");
  assert.ok(replacement);
  await act(async () => { replacement.dispatchEvent(new browser.Event("loadedmetadata")); });
  assert.equal(replacement.currentTime, 0, "시작 위치가 다른 녹음에 이전 요청을 넘기지 않는다");
  assert.doesNotMatch(browser.document.querySelector('[aria-label="수업 녹음"]')?.textContent ?? "", /부터/u);

  const content = browser.document.createElement("div");
  content.innerHTML = `<a href="${url}&t=15">녹음</a><span data-lesson-seconds="65">[01:05]</span>`;
  await act(async () => root.render(<RecordingDock rootRef={{ current: content as unknown as HTMLElement }} />));
  const expand = browser.document.querySelector('section[aria-label="수업 녹음"] button');
  assert.ok(expand instanceof browser.HTMLButtonElement);
  await act(async () => expand.click());
  const seek = button("01:05부터 재생");
  const recording = browser.document.querySelector("video")!;
  await act(async () => { recording.dispatchEvent(new browser.Event("loadedmetadata")); });
  await act(async () => { seek.focus(); seek.click(); });
  assert.ok(browser.document.activeElement === seek);
  assert.equal(recording.currentTime, 80);
});

test("media players expose the playback position only while ready and release the reader", async (context) => {
  const readers: (null | (() => Promise<number | null>))[] = [];
  const track = (reader: (() => Promise<number | null>) | null) => { readers.push(reader); };
  const url = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";
  const root = await render(context, <VideoPlayer url={url} onPositionReaderChange={track} />);
  const reader = readers.at(-1);
  assert.ok(reader);
  assert.equal(await reader(), null, "metadata 전에는 위치를 추정하지 않는다");
  const video = browser.document.querySelector("video");
  assert.ok(video);
  await act(async () => { video.dispatchEvent(new browser.Event("loadedmetadata")); });
  video.currentTime = 2715.4;
  assert.equal(await reader(), 2715.4);
  await act(async () => root.render(<div />));
  assert.equal(readers.at(-1), null, "unmount 뒤에는 오래된 player를 읽지 않는다");
});

test("SoundCloud queues seconds as widget milliseconds and releases its listeners", async (context) => {
  const listeners = new Map<string, () => void>();
  const seeks: number[] = [];
  let plays = 0;
  let pauses = 0;
  let widgetFrame: HTMLIFrameElement;
  const widget = { bind: (event: string, callback: () => void) => listeners.set(event, callback), unbind: (event: string) => {
    assert.ok(widgetFrame.isConnected, "SDK teardown must run before the iframe is detached");
    listeners.delete(event);
  }, seekTo: (value: number) => seeks.push(value), play: () => { plays++; }, pause: () => { pauses++; },
  getPosition: (callback: (milliseconds: number) => void) => callback(125_500) };
  Object.defineProperty(browser, "SC", { configurable: true, value: { Widget: Object.assign((frame: HTMLIFrameElement) => { widgetFrame = frame; return widget; }, { Events: { READY: "ready", ERROR: "error" } }) } });
  context.after(() => Reflect.deleteProperty(browser, "SC"));
  const url = "https://soundcloud.com/artist/mix";
  let positionReader: (() => Promise<number | null>) | null = null;
  const trackReader = (reader: (() => Promise<number | null>) | null) => { positionReader = reader; };
  const root = await render(context, <VideoPlayer url={url} seekRequest={{ seconds: 90 }} onPositionReaderChange={trackReader} />);
  const iframe = browser.document.querySelector("iframe");
  assert.ok(iframe);
  assert.equal(new URL(iframe.src).searchParams.get("url"), url);
  assert.deepEqual(seeks, []);
  const ready = listeners.get("ready");
  assert.ok(ready);
  assert.equal(await positionReader!(), null, "widget READY 전에는 위치를 읽지 않는다");
  await act(async () => ready());
  assert.deepEqual(seeks, [90000]);
  assert.equal(await positionReader!(), 125.5, "widget milliseconds를 초로 바꾼다");
  await act(async () => root.render(<VideoPlayer url={url} seekRequest={{ seconds: 90 }} onPositionReaderChange={trackReader} />));
  assert.deepEqual(seeks, [90000, 90000]);
  assert.equal(plays, 2);
  await act(async () => root.render(<div />));
  assert.equal(listeners.size, 0);
  assert.equal(pauses, 1);
  await act(async () => ready());
  assert.equal(seeks.length, 2);

  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  await act(async () => root.render(<PersistentPlayerHost />));
  await act(async () => playerStore.startTrack({
    key: "link", kind: "soundcloud", url, title: "합주", subtitle: "학생", href: "/community/link", mediaObjectId: null,
  }, 42));
  assert.ok(browser.document.querySelector(".mini-offscreen[inert] iframe"));
  await act(async () => listeners.get("error")!());
  assert.equal(playerStore.getPlayerState().playing, false);
  assert.equal(browser.document.querySelector(".mini-player [role=alert] a")?.getAttribute("href"), url);
  await press("플레이어 다시 불러오기");
  await act(async () => listeners.get("ready")!());
  assert.equal(seeks.at(-1), 42000);
  assert.equal(browser.document.querySelector(".mini-player [role=alert]"), null);
});

test("과제의 재생 실패는 지원되는 원본 시점만 열고 재시도 후 실제 READY에서만 내장 재생을 되살린다", async (context) => {
  const listeners = new Map<string, () => void>();
  const seeks: number[] = [];
  const widget = {
    bind: (event: string, callback: () => void) => listeners.set(event, callback),
    unbind: (event: string) => listeners.delete(event),
    seekTo: (at: number) => seeks.push(at),
    play() {}, pause() {},
  };
  Object.defineProperty(browser, "SC", { configurable: true, value: { Widget: Object.assign(() => widget, { Events: { READY: "ready", ERROR: "error" } }) } });
  const opened: string[] = [];
  const originalOpen = browser.open;
  browser.open = (url) => { opened.push(String(url)); return null; };
  context.after(() => { Reflect.deleteProperty(browser, "SC"); browser.open = originalOpen; });
  const detail = (url: string) => (
    <AssignmentDetailClient
      assignmentId="test-player" actorId="student-player" mediaUrl={url} textHtml={null} savedAt={new Date()}
      analysis={null} task={null} feedbackList={[{ id: "fb", content: "이 부분", timeMarker: 75, createdAt: null }]}
      isAdmin={false} title="피드백 시점" submittedLabel="제출" submittedLabelShort="제출"
      breadcrumb={{ href: "/dashboard/student", label: "과제" }} returnTo="/dashboard/student"
    />
  );
  const root = await render(context, detail("https://soundcloud.com/artist/track"));
  const clock = () => browser.document.querySelector('button[aria-label*="위치"]') as unknown as HTMLButtonElement;
  await act(async () => { listeners.get("error")!(); });
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /재생할 수 없습니다/u);
  assert.ok(clock().getAttribute("aria-label")?.includes("SoundCloud에서 열기"));
  await act(async () => { clock().click(); });
  assert.deepEqual(opened, ["https://soundcloud.com/artist/track#t=1:15"]);
  await press("플레이어 다시 불러오기");
  assert.ok(clock().getAttribute("aria-label")?.includes("SoundCloud에서 열기"));
  await act(async () => { listeners.get("ready")!(); });
  assert.ok(clock().getAttribute("aria-label")?.includes("위치로 이동"));
  await act(async () => { clock().click(); });
  assert.deepEqual(seeks, [75_000]);
  await act(async () => root.render(detail("https://example.test/audio")));
  const video = browser.document.querySelector("video")!;
  await act(async () => { video.dispatchEvent(new browser.Event("error")); });
  assert.equal(clock().disabled, true);
  assert.match(browser.document.body.textContent ?? "", /지금은 시점으로 이동할 수 없습니다/u);
  await act(async () => { clock().click(); });
  assert.equal(opened.length, 1);
});

test("준비 전에 멈춘 플레이어는 준비가 끝나도 예약된 재생을 시작하지 않는다", async (context) => {
  let controller: PlaybackController | null = null;
  const trackController = (next: PlaybackController | null) => { controller = next; };
  const playing: boolean[] = [];
  const trackPlaying = (next: boolean) => { playing.push(next); };
  const mediaUrl = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";
  const root = await render(context, <VideoPlayer url={mediaUrl} onControllerChange={trackController} onPlayingChange={trackPlaying} />);
  const video = browser.document.querySelector("video");
  assert.ok(video);
  await act(async () => { controller!.seek(30); controller!.pause(); });
  await act(async () => { video.dispatchEvent(new browser.Event("loadedmetadata")); });
  assert.equal(video.currentTime, 30, "옮길 위치는 그대로 적용한다");
  assert.equal(playing.at(-1), false, "멈춘 뒤에는 metadata가 와도 재생하지 않는다");
  await act(async () => { controller!.seek(45); });
  assert.equal(playing.at(-1), true, "준비된 뒤의 위치 이동은 그 위치부터 재생한다");
  await act(async () => root.render(<div />));

  const listeners = new Map<string, () => void>();
  const seeks: number[] = [];
  let plays = 0;
  const widget = { bind: (event: string, callback: () => void) => listeners.set(event, callback), unbind: (event: string) => { listeners.delete(event); },
    seekTo: (value: number) => seeks.push(value), play: () => { plays++; }, pause: () => {}, getPosition: () => {}, getDuration: () => {} };
  Object.defineProperty(browser, "SC", { configurable: true, value: { Widget: Object.assign(() => widget, { Events: { READY: "ready", ERROR: "error" } }) } });
  context.after(() => Reflect.deleteProperty(browser, "SC"));
  await act(async () => root.render(<VideoPlayer url="https://soundcloud.com/artist/mix" onControllerChange={trackController} />));
  const ready = listeners.get("ready");
  assert.ok(ready);
  await act(async () => { controller!.seek(30); controller!.pause(); });
  await act(async () => ready());
  assert.deepEqual(seeks, [30000]);
  assert.equal(plays, 0, "멈춘 뒤에는 widget READY가 와도 재생하지 않는다");
});

test("접힌 레일과 휴대폰 메뉴는 99건 넘는 새 소식과 창 복귀 후 0건을 함께 반영한다", async (context) => {
  const { CommunityUnreadProvider } = await import("@/components/community/CommunityUnread");
  const initial = Array.from({ length: 101 }, (_, i) => ({
    postId: String(i), boardType: "GENERAL" as const, category: "general", newPost: 1, newComments: 0,
  }));
  const previousUrl = browser.location.href;
  context.after(() => browser.history.replaceState({}, "", previousUrl));
  browser.history.replaceState({}, "", "/dashboard/student");
  const get = context.mock.method(globalThis, "fetch", async () => Response.json([]));
  await render(context, <CommunityUnreadProvider initial={initial}>
    <AppSidebar role="student" displayName="학생" ownerId="badge" initialNavRail canDeleteAccount={false} pendingPage={null}>
      <h1>홈</h1>
    </AppSidebar>
  </CommunityUnreadProvider>);
  const badge = () => browser.document.querySelector('a[href="/community"] [aria-label="새 글·댓글 101건"]');
  assert.equal(badge()?.textContent, "99+");
  assert.ok(browser.document.querySelector('[aria-label="메뉴 열기, 새 커뮤니티 소식 있음"]'));
  await act(async () => {
    browser.dispatchEvent(new browser.Event("focus"));
    browser.document.dispatchEvent(new browser.Event("visibilitychange"));
  });
  await settle();
  assert.equal(get.mock.callCount(), 1);
  assert.equal(badge(), null);
  assert.ok(browser.document.querySelector('[aria-label="메뉴 열기"]'));
});

test("커뮤니티는 숨은 작업 탭을 읽지 않고 나란히 보이는 칸의 새 댓글까지 기록해 목록을 갱신한다", async (context) => {
  const { TabLocationContext } = await import("@/components/app-shell/tabs/tab-location");
  const { CommunityUnreadProvider, UnreadLabel } = await import("@/components/community/CommunityUnread");
  const post = mixsetPost("split", { mediaUrl: null, mediaObjectId: null }, "GENERAL");
  const initial = [{ postId: post.id, boardType: post.boardType, category: post.category, newPost: 0, newComments: 1 }];
  const calls: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    return Response.json([]);
  });
  postViewCalls.length = 0;
  const pane = (visible: boolean, readAt: number) => (
    <CommunityUnreadProvider initial={initial}>
      <UnreadLabel postId={post.id} />
      <TabLocationContext.Provider value={{ tabId: "work-1", href: "/community/split", active: false, visible, isCurrent: () => false, rename: () => {} }}>
        <PostDetailClient postId={post.id} post={post} initialCommentList={[mixsetComment(String(readAt), post.id, "댓글", null)]}
          commentsReadAt={readAt} currentUserId="student-1" isAdmin={false} returnTo="/community" />
      </TabLocationContext.Provider>
    </CommunityUnreadProvider>
  );
  const root = await render(context, pane(false, 1));
  assert.deepEqual(postViewCalls, []);
  assert.match(browser.document.body.textContent ?? "", /새 댓글 1/u);
  await act(async () => root.render(pane(true, 2)));
  await settle();
  assert.doesNotMatch(browser.document.body.textContent ?? "", /새 댓글 1/u);
  await act(async () => root.render(pane(true, 3)));
  await settle();
  assert.deepEqual(postViewCalls, [2, 3]);
  assert.deepEqual(calls, ["/api/community/unread", "/api/community/unread"]);
});

test("post readers: a student opening someone else's post records a read, the admin sees who read it", async (context) => {
  postReadCalls.length = 0;
  const post = {
    id: "read-post", authorId: "student-2", title: "연습실", contentHtml: "<p>본문</p>",
    category: "general", boardType: "GENERAL" as const, audience: "ALL" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "학생2",
  };
  const root = await render(context, <PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId="student-1" isAdmin={false} returnTo="/community" />);
  await settle();
  assert.deepEqual(postReadCalls, ["read-post"]);
  assert.doesNotMatch(browser.document.body.textContent, /학생에게 알림 보내기/u);
  assert.equal(browser.document.querySelector('[aria-controls="post-readers"]'), null, "학생에게는 읽음 표시가 없다");

  await act(async () => root.render(<div />));
  await act(async () => root.render(<PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId="student-2" isAdmin={false} returnTo="/community" />));
  await settle();
  assert.deepEqual(postReadCalls, ["read-post"], "글쓴이가 연 것은 남기지 않는다");

  const summary = {
    readers: [{ id: "student-1", name: "학생1", firstReadAt: new Date("2026-10-26T05:58:00Z") }],
    unread: [{ id: "student-3", name: "학생3", pushOff: false }],
    canRemind: false,
    lastRemindedAt: null,
  };
  await act(async () => root.render(<div />));
  await act(async () => root.render(<PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId="admin-1" isAdmin readSummary={summary} returnTo="/community" />));
  await settle();
  assert.deepEqual(postReadCalls, ["read-post"], "관리자가 연 것은 남기지 않는다");
  assert.match(browser.document.body.textContent, /학생에게 알림 보내기/u);
  const toggle = browser.document.querySelector('[aria-controls="post-readers"]') as InstanceType<typeof browser.HTMLButtonElement> | null;
  assert.ok(toggle);
  assert.equal(toggle.textContent?.replace(/\s+/gu, " ").trim(), "읽음 1/2");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal(browser.document.getElementById("post-readers"), null);
  await act(async () => toggle.click());
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  const panel = browser.document.getElementById("post-readers");
  assert.match(panel?.textContent ?? "", /학생1.*10\.26 14:58/u);
  assert.match(panel?.textContent ?? "", /아직 안 읽음\s*1\s*학생3/u);
});

test("post readers: an announcement shows push-off students and reminds unread students once per 10 minutes", async (context) => {
  remindCalls.length = 0;
  const post = {
    id: "remind-post", authorId: "admin-1", title: "11월 레슨 일정", contentHtml: "<p>본문</p>",
    category: "", boardType: "ANNOUNCEMENT" as const, audience: "ALL" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "Stann",
  };
  const summary = {
    readers: [{ id: "student-1", name: "학생1", firstReadAt: new Date("2026-11-23T09:31:00Z") }],
    unread: [{ id: "student-2", name: "학생2", pushOff: true }, { id: "student-3", name: "학생3", pushOff: false }],
    canRemind: true,
    lastRemindedAt: null,
  };
  await render(context, <PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId="admin-1" isAdmin readSummary={summary} returnTo="/community" />);
  await settle();
  const toggle = browser.document.querySelector('[aria-controls="post-readers"]') as InstanceType<typeof browser.HTMLButtonElement> | null;
  await act(async () => toggle?.click());
  const panel = () => browser.document.getElementById("post-readers");
  assert.match(panel()?.textContent ?? "", /학생2\s*알림 꺼짐,\s*학생3/u);
  const remind = [...panel()!.querySelectorAll("button")].find((button) => button.textContent?.includes("다시 알리기"));
  assert.equal(remind?.textContent?.trim(), "안 읽은 2명에게 다시 알리기");
  await act(async () => remind!.click());
  await settle();
  assert.deepEqual(remindCalls, ["remind-post"]);
  assert.match(panel()?.textContent ?? "", /다시 알림 보냄 · \d{2}:\d{2} — 10분 뒤 다시 보낼 수 있습니다/u);
  assert.equal([...panel()!.querySelectorAll("button")].some((button) => button.textContent?.includes("다시 알리기")), false, "10분 동안은 다시 누를 수 없다");
});

test("student home notices: confirm hides the card, an opened push shows 확인됨 and clears ?notice=", async (context) => {
  noticeReadCalls.length = 0;
  const notices = [
    { id: "notice-new", body: "내일 레슨은 30분 늦게 7시 30분에 시작해요.", createdAt: new Date("2026-11-23T09:30:00Z") },
    { id: "notice-old", body: "B룸 공사로 A룸에서 해요.", createdAt: new Date("2026-11-18T01:00:00Z") },
  ];
  browser.history.replaceState(null, "", "/dashboard/student?section=today&notice=notice-old");
  await render(context, <PushNoticeCards notices={notices} openedNoticeId="notice-old" />);
  await settle();
  const cards = () => [...browser.document.querySelectorAll('section[aria-label="Stann의 알림"]')];
  assert.equal(cards().length, 2);
  assert.match(cards()[0]?.textContent ?? "", /Stann의 알림 · 11\.23 18:30/u);
  assert.match(cards()[1]?.textContent ?? "", /확인됨/u);
  assert.equal(browser.location.search, "?section=today", "주소의 notice만 지운다");
  assert.deepEqual(noticeReadCalls, ["notice-old"]);

  const confirm = cards()[0]?.querySelector("button");
  assert.equal(confirm?.textContent?.startsWith("확인"), true);
  await act(async () => confirm!.click());
  assert.deepEqual(noticeReadCalls, ["notice-old", "notice-new"]);
  assert.equal(cards().length, 1, "확인한 카드는 바로 사라진다");
});

test("community comment failure and remount preserve the author's draft", async (context) => {
  browser.localStorage.clear();
  const operationIds: unknown[] = [];
  saveComment = async (_id, _previous, data) => { operationIds.push(data.get("operationId")); return { error: "댓글을 저장하지 못했습니다." }; };
  context.after(() => { saveComment = async () => ({}); });
  const post = {
    id: "draft-post", authorId: "student-1", title: "레슨 이야기", contentHtml: "<p>본문</p>",
    category: "general", boardType: "GENERAL" as const, audience: "ALL" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "학생",
  };
  const screen = (actorId: string) => <PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId={actorId} isAdmin={false} returnTo="/community" />;
  const root = await render(context, screen("student-1"));
  await fill("content", "이 부분을 다음 레슨에서 다시 연습하고 싶어요.");
  await press("등록");
  assert.equal(inputValue("content"), "이 부분을 다음 레슨에서 다시 연습하고 싶어요.");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen("student-2")));
  await settle();
  assert.equal(inputValue("content"), "");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen("student-1")));
  await settle();
  assert.match(inputValue("content"), /다음 레슨/);
  saveComment = async (_id, _previous, data) => { operationIds.push(data.get("operationId")); throw new Error("offline"); };
  await press("등록");
  assert.match(inputValue("content"), /다음 레슨/);
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /저장 결과/);
  saveComment = async (_id, _previous, data) => { operationIds.push(data.get("operationId")); return { success: true, commentId: "confirmed-comment" }; };
  await press("등록");
  assert.ok(operationIds[0]);
  assert.deepEqual(operationIds, [operationIds[0], operationIds[0], operationIds[0]]);
  assert.equal(inputValue("content"), "");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen("student-1")));
  await settle();
  assert.equal(inputValue("content"), "");
  await fill("content", "이 부분을 다음 레슨에서 다시 연습하고 싶어요.");
  await press("등록");
  assert.notEqual(operationIds[3], operationIds[0]);
});

test("게시물 삭제는 응답 유실 재시도와 복원 후 새 삭제 의도를 구분한다", async (context) => {
  browser.localStorage.clear();
  const deletePost = async () => {
    await press("게시물 삭제");
    await press("휴지통 이동 확인");
  };
  const requests: Parameters<typeof trashPost>[] = [];
  trashPost = async (...args) => { requests.push(args); throw new Error("response lost"); };
  context.after(() => { trashPost = async () => ({ success: true }); });
  const post = {
    id: "delete-retry-post", authorId: "student-1", title: "레슨 이야기", contentHtml: "<p>본문</p>",
    category: "general", boardType: "GENERAL" as const, audience: "ALL" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "학생",
  };
  const screen = (version: number, deletedAt: Date | null = null) => <PostDetailClient postId={post.id} post={{ ...post, version, deletedAt }} initialCommentList={[]} currentUserId="student-1" isAdmin={false} returnTo="/community" />;
  const root = await render(context, screen(1));
  await deletePost();
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /휴지통으로 이동하지 못했습니다/u);
  await deletePost();
  assert.equal(requests[0][1], requests[1][1]);
  await act(async () => root.render(screen(2, new Date())));
  await act(async () => root.render(screen(3)));
  await deletePost();
  assert.notEqual(requests[1][1], requests[2][1]);
  assert.deepEqual(requests.map((args) => args[2]), [1, 1, 3]);

  // 서버가 돌려준 충돌 안내는 production에서도 그대로 보여 준다.
  trashPost = async () => ({ success: false, error: "다른 화면에서 이 게시물이 먼저 변경되었습니다. 현재 초안은 유지됩니다." });
  await deletePost();
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /먼저 변경되었습니다/u);
});

test("멘션을 남긴 댓글을 연속 수정하면 두 번째 저장은 직전 저장본을 기준으로 한다", async (context) => {
  const { CommentEditForm } = await import("@/components/community/CommentEditForm");
  const previous = portalMocks.editComment;
  context.after(() => { portalMocks.editComment = previous; });
  const bases: string[] = [];
  portalMocks.editComment = async (_id, _post, input) => {
    bases.push(input.expectedHtml);
    assert.deepEqual(input.mentionIds, ["other"]);
    return { success: true, contentHtml: input.content };
  };
  const html = (text: string) => `<p><span data-mention-id="other">@학생</span> ${text}</p>`;
  const form = (text: string) => <CommentEditForm key={text} actorId="author" postId="post"
    comment={{ id: "edited", contentHtml: html(text) }} label="댓글" onCancel={() => {}} onSaved={() => {}} />;
  const root = await render(context, form("원문"));
  for (const text of ["첫 수정", "둘째 수정"]) {
    await fill(browser.document.querySelector("textarea")!.id, `@학생 ${text}`);
    await press("저장");
    await act(async () => root.render(form(text)));
  }
  assert.deepEqual(bases, [html("원문"), html("첫 수정")]);
});

test("답글을 쓰는 사이 원 댓글이 지워지면 입력을 그 자리에 남기고, 쓴 글을 새 댓글 입력으로 옮기거나 버린다", async (context) => {
  browser.localStorage.clear();
  saveComment = async () => ({ error: "원 댓글이 삭제되어 답글을 달 수 없습니다. 댓글 목록을 새로 확인해 주세요.", replyRootMissing: true });
  context.after(() => { saveComment = async () => ({}); });
  const post = {
    id: "orphan-post", authorId: "student-1", title: "연습실 같이 쓰실 분", contentHtml: "<p>본문</p>",
    category: "general", boardType: "GENERAL" as const, audience: "ALL" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "학생",
  };
  const at = (minute: number) => new Date(Date.UTC(2026, 10, 20, 6, minute));
  const row = (id: string, authorId: string, authorName: string, text: string, minute: number) => (
    { id, postId: post.id, authorId, contentHtml: `<p>${text}</p>`, createdAt: at(minute), updatedAt: null, timeMarkerSeconds: null, timeMarkerEndSeconds: null, parentId: null, authorName, authorRole: "student" }
  );
  const first = row("o-root", "student-2", "이학생", "저 갈게요", 1);
  const second = row("o-other", "student-3", "박학생", "녹음은요?", 2);
  const third = row("o-third", "student-3", "박학생", "몇 시예요?", 3);
  const detail = (list: (typeof first)[]) => (
    <PostDetailClient postId={post.id} post={post} initialCommentList={list} currentUserId="student-1" isAdmin={false} returnTo="/community" />
  );
  const root = await render(context, detail([first, second, third]));
  const replyInput = () => {
    const input = browser.document.querySelector('form input[name="content"]:not([placeholder="댓글을 입력하세요..."])');
    return input instanceof browser.HTMLInputElement ? input : null;
  };
  const mainInput = () => {
    const input = browser.document.querySelector('input[placeholder="댓글을 입력하세요..."]');
    assert.ok(input instanceof browser.HTMLInputElement);
    return input;
  };
  const alertText = () => browser.document.querySelector('[role="alert"]')?.textContent ?? "";

  // 등록했는데 원 댓글이 이미 지워졌으면, 입력은 그대로 두고 등록 대신 버리기·새 댓글로 남기기를 둔다.
  await press("이학생 댓글에 답글");
  await fill(replyInput()!.id, "저도 갈게요");
  const refreshesBefore = routerRefreshes;
  await press("등록");
  assert.equal(alertText(), "원 댓글이 삭제되어 답글을 달 수 없습니다. 쓴 글은 새 댓글로 남길 수 있습니다.");
  assert.equal(routerRefreshes, refreshesBefore + 1, "댓글 목록을 다시 받는다");
  assert.equal(replyInput()!.value, "저도 갈게요");
  assert.equal([...browser.document.querySelectorAll("button")].some((element) => element.textContent === "등록" && element.closest("form") === replyInput()!.form), false);

  // 새 목록에서 원 댓글이 사라져도 입력은 원래 자리("삭제된 댓글입니다" 아래)에 남는다.
  await act(async () => root.render(detail([second, third])));
  await settle();
  const items = [...commentsSection()!.querySelectorAll(":scope > ol > li")];
  assert.match(items[0]?.textContent ?? "", /삭제된 댓글입니다/u, "지워진 원 댓글 자리는 작성 순서 그대로");
  assert.equal(replyInput()!.value, "저도 갈게요", "쓴 글은 그대로다");
  assert.equal(browser.document.querySelector(`label[for="${replyInput()!.id}"]`)?.textContent, "삭제된 댓글에 쓰던 답글");

  const full = "가".repeat(5000);
  await fill(mainInput().id, full);
  await press("새 댓글로 남기기");
  assert.equal(mainInput().value, full);
  assert.equal(replyInput()!.value, "저도 갈게요");
  assert.match(alertText(), /5,000자를 넘습니다/u);
  await fill(mainInput().id, "");
  await press("새 댓글로 남기기");
  assert.equal(replyInput(), null, "답글 입력은 닫힌다");
  assert.equal(mainInput().value, "저도 갈게요", "쓴 글이 아래 댓글 입력으로 옮겨진다");
  assert.equal(browser.document.activeElement, mainInput(), "초점도 댓글 입력으로 간다");
  assert.doesNotMatch(browser.document.body.textContent ?? "", /삭제된 댓글입니다/u, "답글이 없던 지워진 자리는 닫으면 사라진다");

  // 목록에서 원 댓글이 사라진 것을 먼저 알게 된 경우. 댓글 입력에 쓰던 글이 있으면 한 칸 띄워 뒤에 붙인다.
  await press("박학생 댓글에 답글");
  await fill(replyInput()!.id, "녹음 공유해요");
  const typing = replyInput()!;
  typing.focus();
  await act(async () => root.render(detail([third])));
  await settle();
  // DOM 노드끼리 assert.equal로 견주면 실패할 때 차이를 그리느라 멈추므로 같은 노드인지만 본다.
  assert.ok(replyInput() === typing, "쓰던 입력을 다시 만들지 않는다(초점·한글 조합이 끊기지 않는다)");
  assert.ok(browser.document.activeElement === typing, "쓰던 입력의 초점이 그대로다");
  assert.equal(alertText(), "원 댓글이 삭제되어 답글을 달 수 없습니다. 쓴 글은 새 댓글로 남길 수 있습니다.");
  await press("새 댓글로 남기기");
  assert.equal(mainInput().value, "저도 갈게요 녹음 공유해요");

  // 버리면 답글 초안도 지우고, 연 버튼이 사라졌으니 댓글 제목으로 초점이 간다.
  await press("박학생 댓글에 답글");
  await fill(replyInput()!.id, "지울 글");
  await act(async () => root.render(detail([])));
  await settle();
  await press("버리기");
  assert.equal(replyInput(), null);
  assert.equal(browser.document.activeElement?.id, commentsSection()?.getAttribute("aria-labelledby"));
  await act(async () => root.render(detail([third])));
  await settle();
  await press("박학생 댓글에 답글");
  assert.equal(replyInput()!.value, "", "버린 답글은 초안에도 남지 않는다");
});

test("failed comment deletion keeps the conversation and unfinished reply visible", async (context) => {
  browser.localStorage.clear();
  removeComment = async () => { throw new Error("offline"); };
  context.after(() => { removeComment = async () => ({ success: true }); });
  const post = {
    id: "delete-post", authorId: "student-1", title: "레슨 이야기", contentHtml: "<p>본문</p>",
    category: "general", boardType: "GENERAL" as const, audience: "ALL" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "학생",
  };
  const comment = { id: "comment-1", postId: post.id, authorId: "student-1", contentHtml: "<p>기존 대화</p>", createdAt: new Date(), updatedAt: null, timeMarkerSeconds: null, timeMarkerEndSeconds: null, parentId: null, authorName: "학생", authorRole: "student" };
  await render(context, <PostDetailClient postId={post.id} post={post} initialCommentList={[comment]} currentUserId="student-1" isAdmin={false} returnTo="/community" />);
  await fill("content", "아직 작성 중인 답글");
  await press("학생 댓글 삭제");
  assert.equal(browser.document.activeElement?.textContent, "취소", "확인은 취소에서 시작한다");
  await press("댓글 삭제 확인");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /댓글을 삭제하지 못했습니다/);
  assert.equal(browser.document.activeElement?.getAttribute("aria-label"), "학생 댓글 삭제", "실패 뒤 확인을 연 버튼으로 돌아간다");
  assert.match(browser.document.body.textContent, /기존 대화/);
  assert.equal(inputValue("content"), "아직 작성 중인 답글");

  // 화면을 열어 둔 사이 게시물이 휴지통으로 갔으면 서버가 돌려준 이유를 보인다. 지금 화면은 action의 revalidatePath가
  // 같은 응답에 담아 보내므로 client가 따로 다시 받지 않는다(두 번 그리지 않는다).
  const refreshesBefore = routerRefreshes;
  removeComment = async () => ({ error: "휴지통으로 옮겨진 게시물의 댓글은 삭제할 수 없습니다." });
  await press("학생 댓글 삭제");
  await press("댓글 삭제 확인");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /휴지통으로 옮겨진 게시물/u);
  assert.equal(routerRefreshes, refreshesBefore);
  assert.equal(inputValue("content"), "아직 작성 중인 답글");
});

test("댓글 답글은 원 댓글 묶음 아래 한 입력에서 쓰고, 지워진 원 댓글 자리 아래 답글은 남되 새 답글은 받지 않는다", async (context) => {
  browser.localStorage.clear();
  const submissions: { postId: string; parentId: unknown; content: unknown }[] = [];
  saveComment = async (postId, _previous, data) => {
    submissions.push({ postId, parentId: data.get("parentId"), content: data.get("content") });
    return { success: true, commentId: "reply-new" };
  };
  context.after(() => { saveComment = async () => ({}); });
  const post = {
    id: "reply-post", authorId: "student-1", title: "연습실 같이 쓰실 분", contentHtml: "<p>본문</p>",
    category: "general", boardType: "GENERAL" as const, audience: "ALL" as const, isPinned: false, mediaUrl: null,
    mediaObjectId: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    restoreLocked: false, version: 1, authorName: "학생",
  };
  const at = (minute: number) => new Date(Date.UTC(2026, 9, 26, 6, minute));
  const row = (id: string, authorId: string, authorName: string, text: string, minute: number, parentId: string | null) => (
    { id, postId: post.id, authorId, contentHtml: `<p>${text}</p>`, createdAt: at(minute), updatedAt: null, timeMarkerSeconds: null, timeMarkerEndSeconds: null, parentId, authorName, authorRole: authorName === "Stann" ? "admin" : "student" }
  );
  const comments = [
    row("c-root", "student-2", "이학생", "저 갈게요", 1, null),
    row("c-gone-reply", "student-3", "박학생", "헤드폰 챙길게요", 2, "c-gone"),
    row("c-reply", "student-1", "학생", "좋아요", 3, "c-root"),
    row("c-other", "student-3", "박학생", "녹음은요?", 4, null),
  ];
  const detail = (list: typeof comments) => (
    <PostDetailClient postId={post.id} post={post} initialCommentList={list} currentUserId="student-1" isAdmin={false} returnTo="/community" />
  );
  const root = await render(context, detail(comments));
  const section = commentsSection();
  assert.ok(section);
  assert.match(section.querySelector("h2")?.textContent ?? "", /댓글\s*4/u, "답글을 포함해 보이는 글 수");
  const groups = [...section.querySelectorAll(":scope > ol > li")];
  assert.deepEqual(
    groups.map((group) => group.textContent?.includes("삭제된 댓글입니다") ? "deleted" : group.querySelector("p span")?.textContent),
    ["이학생", "deleted", "박학생"],
    "지워진 원 댓글 묶음은 첫 답글 시각 자리에 놓인다",
  );
  const replies = section.querySelector('ol[aria-label="이학생 댓글의 답글"]');
  assert.match(replies?.textContent ?? "", /좋아요/u, "답글은 원 댓글 아래 묶음에 들어간다");
  const deletedGroup = groups[1]!;
  assert.match(deletedGroup.textContent ?? "", /헤드폰 챙길게요/u, "원 댓글이 지워져도 답글은 남는다");
  assert.equal([...deletedGroup.querySelectorAll("button")].filter((element) => element.textContent === "답글").length, 0, "지워진 묶음에는 새 답글을 달 수 없다");

  const replyInput = () => {
    const input = browser.document.querySelector('input[placeholder="답글을 입력하세요..."]');
    return input instanceof browser.HTMLInputElement ? input : null;
  };
  assert.equal(replyInput(), null, "답글 입력은 누르기 전에는 없다");
  await press("이학생 댓글에 답글");
  assert.equal(button("이학생 댓글에 답글").getAttribute("aria-expanded"), "true");
  assert.ok(replyInput());
  assert.equal(replyInput()!.value, "");
  assert.equal(browser.document.activeElement, replyInput(), "열면 답글 입력으로 초점이 간다");
  assert.equal(browser.document.querySelector(`label[for="${replyInput()!.id}"]`)?.textContent, "이학생 댓글에 답글");
  await press("학생 답글에 답글");
  assert.equal(replyInput()!.value, "@학생 ", "답글의 답글은 같은 묶음 입력에 @이름이 들어간다");
  assert.equal(browser.document.querySelectorAll('input[placeholder="답글을 입력하세요..."]').length, 1, "답글 입력은 하나만 열린다");
  assert.equal(button("등록").disabled, true, "미리 넣은 @이름만으로는 등록하지 않는다");
  await press("이학생 댓글에 답글");
  assert.equal(replyInput()!.value, "", "원 댓글의 답글로 바꾸면 앞서 넣은 @이름만 있던 입력을 비운다");
  await press("학생 답글에 답글");
  assert.equal(replyInput()!.value, "@학생 ");

  await fill(replyInput()!.id, "@학생 순서 바꿔도 될까요?");
  await act(async () => {
    replyInput()!.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  await settle();
  assert.equal(replyInput(), null, "Esc로 닫는다");
  assert.equal(browser.document.activeElement?.getAttribute("aria-label"), "학생 답글에 답글", "닫으면 연 버튼으로 돌아간다");
  await press("이학생 댓글에 답글");
  assert.equal(replyInput()!.value, "@학생 순서 바꿔도 될까요?", "닫아도 묶음별 초안은 남는다");
  const rootInput = browser.document.querySelector('input[placeholder="댓글을 입력하세요..."]');
  assert.ok(rootInput instanceof browser.HTMLInputElement);
  assert.equal(rootInput.value, "", "원 댓글 입력과 초안을 나눠 쓴다");

  await press("등록");
  assert.deepEqual(submissions, [{ postId: post.id, parentId: "c-root", content: "@학생 순서 바꿔도 될까요?" }]);
  assert.equal(replyInput(), null, "등록하면 닫힌다");
  assert.equal(routerRefreshes > 0, true);
  await press("이학생 댓글에 답글");
  assert.equal(replyInput()!.value, "", "등록한 답글 초안은 지운다");

  // 답글이 있는 원 댓글 삭제 확인은 답글이 남는다고 알린다. 내 답글 삭제 확인은 답글 문구를 쓴다.
  await press("학생 답글 삭제");
  assert.match(browser.document.body.textContent ?? "", /이 답글을 삭제할까요\?/u);
  // 지우고 새 목록이 오면 초점은 지운 자리 다음 댓글로 간다(문서 처음으로 빠지지 않는다).
  await press("답글 삭제 확인");
  const remaining = comments.filter((comment) => comment.id !== "c-reply");
  await act(async () => root.render(detail(remaining)));
  await settle();
  assert.equal(browser.document.activeElement?.id, "comment-c-gone-reply", "지운 답글 다음 댓글로 초점이 간다");

  // 답글 등록을 기다리는 사이 다른 묶음의 답글 입력을 열면, 앞 답글 저장이 끝나도 새 입력과 초점은 그대로다.
  let finishSave: (value: Awaited<ReturnType<typeof saveComment>>) => void = () => {};
  saveComment = () => new Promise((resolve) => { finishSave = resolve; });
  await press("이학생 댓글에 답글");
  await fill(replyInput()!.id, "먼저 쓴 답글");
  await press("등록");
  await press("박학생 댓글에 답글");
  const otherLabel = () => browser.document.querySelector(`label[for="${replyInput()?.id}"]`)?.textContent;
  assert.equal(otherLabel(), "박학생 댓글에 답글");
  await act(async () => { finishSave({ success: true, commentId: "reply-late" }); });
  await settle();
  assert.ok(replyInput(), "앞 답글 저장이 끝나도 새로 연 입력은 닫히지 않는다");
  assert.equal(otherLabel(), "박학생 댓글에 답글");
  assert.equal(browser.document.activeElement, replyInput(), "초점도 새로 연 입력에 남는다");
});

/** 댓글 구역: 제목(h2, useId)으로 이름을 갖는 section. */
function commentsSection() {
  return [...browser.document.querySelectorAll("section[aria-labelledby]")]
    .find((section) => section.querySelector(":scope > h2")?.id === section.getAttribute("aria-labelledby")
      && /^댓글/u.test(section.querySelector(":scope > h2")?.textContent ?? "")) ?? null;
}

function mixsetPost(id: string, media: { mediaUrl: string | null; mediaObjectId: string | null }, boardType: "FEEDBACK" | "GENERAL" = "FEEDBACK") {
  return {
    id, authorId: "student-1", title: "금요일 믹스셋", contentHtml: "<p>본문</p>",
    category: "general", boardType, audience: "ALL" as const, isPinned: false, ...media,
    createdAt: new Date(), updatedAt: new Date(), deletedAt: null as Date | null,
    restoreLocked: false, version: 1, authorName: "학생",
  };
}

function mixsetComment(id: string, postId: string, text: string, timeMarkerSeconds: number | null, timeMarkerEndSeconds: number | null = null) {
  return { id, postId, authorId: "student-2", contentHtml: `<p>${text}</p>`, createdAt: new Date(), updatedAt: null, timeMarkerSeconds, timeMarkerEndSeconds, parentId: null as string | null, authorName: "다른 학생", authorRole: "student" as string | null };
}

test("믹스셋 링크 상세는 본문 위에 플레이어를 두고 댓글 시점을 누를 때마다 그 위치로 이동한다", async (context) => {
  browser.localStorage.clear();
  const post = mixsetPost("mixset-link", { mediaUrl: "https://www.youtube.com/watch?v=aqz-KE-bpKQ", mediaObjectId: null });
  const comments = [mixsetComment("c-1", post.id, "여기 전환이 좋아요", 754), mixsetComment("c-2", post.id, "전체적으로 좋았어요", null)];
  await render(context, <PostDetailClient postId={post.id} post={post} initialCommentList={comments} currentUserId="student-1" isAdmin={false} returnTo="/community" />);
  const region = browser.document.querySelector('section[aria-label="믹스셋 재생"]');
  assert.ok(region);
  const video = region.querySelector("video");
  assert.ok(video);
  assert.ok(region.compareDocumentPosition(browser.document.querySelector(".pb-5.leading-7")!) & browser.Node.DOCUMENT_POSITION_FOLLOWING, "플레이어는 본문 위에 놓인다");
  const chips = [...browser.document.querySelectorAll("button")].filter((element) => element.getAttribute("aria-label")?.endsWith("위치로 이동"));
  assert.deepEqual(chips.map((element) => element.textContent), ["12:34"], "시점 없는 댓글에는 시점 표시가 없다");
  const seekStatus = region.querySelector('[role="status"]');
  assert.ok(seekStatus, "이동 안내 영역은 첫 안내 전부터 있다");
  assert.equal(seekStatus.textContent, "");
  await act(async () => { video.dispatchEvent(new browser.Event("loadedmetadata")); });
  await press("12:34 위치로 이동");
  assert.equal(video.currentTime, 754);
  assert.match(seekStatus.textContent ?? "", /12:34 위치부터 재생/u);
  const firstAnnouncement = seekStatus.firstElementChild;
  assert.ok(firstAnnouncement);
  video.currentTime = 800;
  await press("12:34 위치로 이동");
  assert.equal(video.currentTime, 754, "같은 시점을 다시 눌러도 다시 이동한다");
  assert.equal(region.querySelector('[role="status"]'), seekStatus, "안내 영역은 다시 만들지 않는다");
  assert.match(seekStatus.textContent ?? "", /12:34 위치부터 재생/u);
  assert.notEqual(seekStatus.firstElementChild, firstAnnouncement, "같은 시점을 다시 눌러도 새 안내 노드로 다시 읽힌다");
});

test("믹스셋 오디오 상세는 metadata 뒤에 시점으로 이동해 재생하고 현재 위치로 댓글 시점을 채운다", async (context) => {
  browser.localStorage.clear();
  const post = mixsetPost("mixset-audio", { mediaUrl: "/api/media/audio-1", mediaObjectId: "audio-1" });
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  await render(context, <PostDetailClient postId={post.id} post={post} initialCommentList={[mixsetComment("c-1", post.id, "드롭", 3930)]} currentUserId="student-1" isAdmin={false} returnTo="/community" />);
  // 업로드 오디오는 파형 플레이어가 앱 공용 오디오 요소(문서에 붙이지 않음)를 조작해 화면을 떠나도 이어 간다.
  const slider = browser.document.querySelector('section[aria-label="믹스셋 재생"] [role="slider"]');
  assert.ok(slider, "파형은 재생 위치 slider다");
  assert.equal(slider.getAttribute("aria-valuetext"), "0초");
  assert.equal(browser.document.querySelector("audio"), null, "문서 안에 두 번째 오디오 요소를 만들지 않는다");
  const positionStatus = browser.document.querySelector('form [role="status"]');
  assert.ok(positionStatus, "현재 위치 안내 영역은 첫 안내 전부터 있다");
  assert.equal(positionStatus.textContent, "");
  await press("현재 위치");
  assert.equal(browser.document.querySelector('form [role="status"]'), positionStatus, "안내 영역은 다시 만들지 않는다");
  assert.match(positionStatus.textContent ?? "", /재생 위치를 읽지 못했습니다/u);
  assert.equal(inputValue("timeMarker"), "");
  await press("1:05:30 위치로 이동");
  const audio = playerStore.getSharedAudio();
  assert.ok(audio);
  assert.equal(audio.getAttribute("preload"), "metadata");
  assert.equal(audio.currentTime, 0, "metadata 전에는 이동을 미룬다");
  await act(async () => { audio.dispatchEvent(new browser.Event("loadedmetadata") as unknown as Event); });
  assert.equal(audio.currentTime, 3930);
  assert.equal(audio.paused, false, "이동한 위치부터 재생한다");
  audio.currentTime = 754.9;
  await press("현재 위치");
  assert.equal(inputValue("timeMarker"), "12:34", "초 단위 내림으로 채운다");
  assert.equal(browser.document.activeElement?.getAttribute("name"), "content", "이어서 댓글 내용을 입력한다");
  await press("시점 비우기");
  assert.equal(inputValue("timeMarker"), "");
});

test("믹스셋 파형은 시점 댓글 아이콘·말풍선으로 댓글을 찾고, 재생 중에 떠나면 미니 플레이어가 이어 가다 돌아오면 다시 화면이 맡는다", async (context) => {
  browser.localStorage.clear();
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  const peaks = { version: 1, duration: 3500, peaks: Array.from({ length: 1000 }, (_, index) => (index % 10) / 10) };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => (
    String(input).endsWith("/peaks") ? new Response(JSON.stringify(peaks), { status: 200 }) : new Response(null, { status: 404 })
  )) as typeof fetch;
  context.after(() => { globalThis.fetch = originalFetch; });
  const post = mixsetPost("mixset-wave", { mediaUrl: "/api/media/audio-2", mediaObjectId: "audio-2" });
  const comments = [
    { ...mixsetComment("c-stann", post.id, "여기 전환에서 킥이 겹쳐요.", 845), authorName: "Stann" },
    mixsetComment("c-student", post.id, "드롭", 280),
  ];
  const detail = <PostDetailClient postId={post.id} post={post} initialCommentList={comments} currentUserId="student-1" isAdmin={false} returnTo="/community" />;
  const root = await render(context, <>{detail}<PersistentPlayerHost /></>);
  const region = browser.document.querySelector('section[aria-label="믹스셋 재생"]');
  assert.ok(region);
  assert.ok(region.querySelectorAll(".waveform-bars--rest > span").length >= 16, "저장된 파형을 막대로 그린다");
  assert.equal(region.querySelector('[role="slider"]')?.getAttribute("aria-valuemax"), "3500");
  const stannMarker = button("Stann 14:05 댓글");
  assert.equal(stannMarker.textContent, "S");
  assert.match(stannMarker.className, /bg-primary/u, "Stann 댓글은 먹색");
  assert.match(button("다른 학생 04:40 댓글").className, /bg-selected/u);
  await press("Stann 14:05 댓글");
  await press("Stann 14:05 댓글로 이동");
  assert.equal(browser.document.activeElement?.id, "comment-c-stann", "말풍선을 누르면 그 댓글로 간다");

  // 재생 중에 화면을 떠나면 하단 미니 플레이어가 같은 오디오 요소로 이어 간다.
  await press("재생");
  const audio = playerStore.getSharedAudio();
  assert.ok(audio);
  await act(async () => { audio.dispatchEvent(new browser.Event("loadedmetadata") as unknown as Event); audio.dispatchEvent(new browser.Event("play") as unknown as Event); });
  assert.equal(browser.document.querySelector('section[aria-label="이어 듣기 플레이어"]'), null, "게시물 화면이 맡는 동안 미니 플레이어는 없다");
  await act(async () => root.render(<><div /><PersistentPlayerHost /></>));
  await settle();
  const bar = browser.document.querySelector('section[aria-label="이어 듣기 플레이어"]');
  assert.ok(bar, "떠나면 미니 플레이어가 보인다");
  assert.equal(audio.paused, false, "소리는 끊기지 않는다");
  assert.equal(bar.querySelector("a")?.getAttribute("href"), `/community/${post.id}?returnTo=%2Fcommunity`);
  assert.equal(browser.document.documentElement.dataset.miniPlayer, "on", "화면 끝 내용이 가려지지 않게 여백을 둔다");
  audio.currentTime = 754;
  await act(async () => { audio.dispatchEvent(new browser.Event("timeupdate") as unknown as Event); });

  // 돌아오면 미니 플레이어가 사라지고 화면 파형이 같은 위치를 보인다.
  await act(async () => root.render(<>{detail}<PersistentPlayerHost /></>));
  await settle();
  assert.equal(browser.document.querySelector('section[aria-label="이어 듣기 플레이어"]'), null);
  assert.equal(browser.document.querySelector('section[aria-label="믹스셋 재생"] [role="slider"]')?.getAttribute("aria-valuetext"), "12분 34초");
  assert.equal(button("일시정지").getAttribute("aria-label"), "일시정지");

  // 멈춘 채로 떠나면 미니 플레이어 없이 끝낸다.
  await press("일시정지");
  await act(async () => { audio.dispatchEvent(new browser.Event("pause") as unknown as Event); });
  await act(async () => root.render(<><div /><PersistentPlayerHost /></>));
  await settle();
  assert.equal(browser.document.querySelector('section[aria-label="이어 듣기 플레이어"]'), null);
  assert.equal(browser.document.documentElement.dataset.miniPlayer, undefined);
});

test("믹스셋 파형: 이 화면이 맡은 곡을 멈춘 채 파형을 화살표로 옮기면 위치만 옮기고 재생하지 않는다", async (context) => {
  browser.localStorage.clear();
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(null, { status: 404 })) as typeof fetch;
  context.after(() => { globalThis.fetch = originalFetch; });
  const post = mixsetPost("mixset-seek", { mediaUrl: "/api/media/audio-seek", mediaObjectId: null });
  await render(context, <PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId="student-1" isAdmin={false} returnTo="/community" />);
  await press("재생");
  const audio = playerStore.getSharedAudio();
  assert.ok(audio);
  await act(async () => { audio.dispatchEvent(new browser.Event("loadedmetadata") as unknown as Event); audio.dispatchEvent(new browser.Event("play") as unknown as Event); });
  await press("일시정지");
  await act(async () => { audio.dispatchEvent(new browser.Event("pause") as unknown as Event); });
  assert.equal(audio.paused, true);

  const slider = browser.document.querySelector('section[aria-label="믹스셋 재생"] [role="slider"]');
  assert.ok(slider);
  await act(async () => {
    slider.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(audio.paused, true, "멈춘 채 옮기면 재생하지 않는다");
  assert.equal(playerStore.getPlayerState().playing, false);
  assert.equal(playerStore.getPlayerState().position, 5, "위치는 5초 옮긴다");
});

test("미니 플레이어는 공용 오디오가 재생하지 못하면 알리고, 다시 시작하면 지운다", async (context) => {
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  await render(context, <PersistentPlayerHost />);
  const track = { key: "broken-audio", kind: "audio" as const, url: "/api/media/broken", title: "깨진 오디오", subtitle: "", href: "/community/broken-audio", mediaObjectId: null };
  await act(async () => playerStore.startTrack(track));
  const audio = playerStore.getSharedAudio();
  assert.ok(audio);
  const bar = () => browser.document.querySelector('section[aria-label="이어 듣기 플레이어"]');
  assert.ok(bar());
  assert.equal(bar()?.querySelector('[role="alert"]'), null);
  await act(async () => { audio.dispatchEvent(new browser.Event("error") as unknown as Event); });
  assert.equal(bar()?.querySelector('[role="alert"]')?.textContent, "오디오를 재생하지 못했습니다");
  assert.equal(playerStore.getPlayerState().playing, false);
  await act(async () => playerStore.startTrack(track));
  assert.equal(bar()?.querySelector('[role="alert"]'), null, "다시 시작하면 지운다");
});

test("댓글 시점 칸은 매체가 있는 믹스셋에만 보이고 시점·작업 식별자·초안을 함께 다룬다", async (context) => {
  browser.localStorage.clear();
  const submissions: { content: unknown; timeMarker: unknown; operationId: unknown }[] = [];
  saveComment = async (_id, _previous, data) => {
    submissions.push({ content: data.get("content"), timeMarker: data.get("timeMarker"), operationId: data.get("operationId") });
    return { error: "댓글을 저장하지 못했습니다." };
  };
  context.after(() => { saveComment = async () => ({}); });
  const screen = (post: ReturnType<typeof mixsetPost>) => <PostDetailClient postId={post.id} post={post} initialCommentList={[]} currentUserId="student-1" isAdmin={false} returnTo="/community" />;
  const root = await render(context, screen(mixsetPost("general-post", { mediaUrl: null, mediaObjectId: null }, "GENERAL")));
  assert.equal(browser.document.querySelector('input[name="timeMarker"]'), null, "일반 게시물에는 시점 칸이 없다");
  assert.equal(browser.document.querySelector('section[aria-label="믹스셋 재생"]'), null);
  await act(async () => root.render(screen(mixsetPost("no-media", { mediaUrl: null, mediaObjectId: null }))));
  await settle();
  assert.equal(browser.document.querySelector('input[name="timeMarker"]'), null, "매체 없는 믹스셋에도 시점 칸이 없다");

  const post = mixsetPost("with-media", { mediaUrl: "https://youtu.be/aqz-KE-bpKQ", mediaObjectId: null });
  await act(async () => root.render(screen(post)));
  await settle();
  const timeInput = browser.document.querySelector('input[name="timeMarker"]');
  assert.ok(timeInput instanceof browser.HTMLInputElement);
  assert.equal(browser.document.querySelector(`label[for="${timeInput.id}"]`)?.textContent, "시점");
  await fill("content", "브레이크 다음이 좋아요");
  await fill("timeMarker", "abc");
  await press("등록");
  assert.equal(submissions.length, 0, "형식이 틀린 시점은 보내지 않는다");
  assert.equal(timeInput.getAttribute("aria-invalid"), "true");
  assert.match(browser.document.querySelector('[role="alert"]')?.textContent ?? "", /재생 시점은/u);
  await fill("timeMarker", "1:05:30");
  assert.equal(timeInput.getAttribute("aria-invalid"), null);
  await press("등록");
  await fill("timeMarker", "1:05:31");
  await press("등록");
  assert.deepEqual(submissions.map(({ content, timeMarker }) => [content, timeMarker]), [["브레이크 다음이 좋아요", "1:05:30"], ["브레이크 다음이 좋아요", "1:05:31"]]);
  assert.notEqual(submissions[0].operationId, submissions[1].operationId, "시점이 바뀌면 다른 제출이다");

  // 이탈 뒤 돌아오면 시점까지 초안으로 복원하고, 확인된 저장 뒤에는 둘 다 비운다.
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen(post)));
  await settle();
  assert.equal(inputValue("timeMarker"), "1:05:31");
  assert.equal(inputValue("content"), "브레이크 다음이 좋아요");
  saveComment = async (_id, _previous, data) => {
    submissions.push({ content: data.get("content"), timeMarker: data.get("timeMarker"), operationId: data.get("operationId") });
    return { success: true, commentId: "saved-comment" };
  };
  await press("등록");
  assert.equal(submissions.at(-1)?.operationId, submissions[1].operationId, "복원한 초안의 재시도는 같은 제출이다");
  assert.equal(inputValue("timeMarker"), "");
  assert.equal(inputValue("content"), "");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen(post)));
  await settle();
  assert.equal(inputValue("timeMarker"), "");
  assert.equal(inputValue("content"), "");
});

test("늦게 끝난 현재 위치 읽기는 그 사이 직접 입력한 시점이나 저장 뒤 비운 칸을 덮지 않는다", async (context) => {
  browser.localStorage.clear();
  const reads: ((seconds: number | null) => void)[] = [];
  const readPlaybackPosition = () => new Promise<number | null>((resolve) => { reads.push(resolve); });
  saveComment = async () => ({ success: true, commentId: "late-read-comment" });
  context.after(() => { saveComment = async () => ({}); });
  const screen = () => <CommentForm postId="late-read-post" actorId="student-1" onSaved={() => {}} allowTimeMarker readPlaybackPosition={readPlaybackPosition} />;
  const root = await render(context, screen());

  // 읽기가 끝나기 전에 직접 입력하면 입력값이 이긴다.
  await press("현재 위치");
  assert.equal(reads.length, 1);
  await fill("timeMarker", "2:00");
  await act(async () => { reads[0](754); });
  await settle();
  assert.equal(inputValue("timeMarker"), "2:00", "늦게 도착한 12:34로 덮지 않는다");
  assert.equal(browser.document.querySelector('form [role="status"]')?.textContent, "", "늦은 읽기 결과를 안내하지 않는다");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen()));
  await settle();
  assert.equal(inputValue("timeMarker"), "2:00", "초안도 직접 입력한 시점을 유지한다");

  // 저장이 확인되어 칸을 비운 뒤 도착한 읽기 결과도 버린다.
  await fill("content", "브레이크 다음이 좋아요");
  await press("현재 위치");
  assert.equal(reads.length, 2);
  await press("등록");
  assert.equal(inputValue("content"), "");
  assert.equal(inputValue("timeMarker"), "");
  await act(async () => { reads[1](754); });
  await settle();
  assert.equal(inputValue("timeMarker"), "", "저장 뒤 비운 칸을 다시 채우지 않는다");
  await act(async () => root.render(<div />));
  await act(async () => root.render(screen()));
  await settle();
  assert.equal(inputValue("timeMarker"), "", "초안에도 늦은 읽기 결과를 남기지 않는다");
});

test("믹스셋 목록 줄은 링크 플레이어를 누른 줄에만 열고, 오디오 줄은 하단 미니 플레이어(공용 곡)로 재생하며 매체 없음 줄은 그대로 둔다", async (context) => {
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  const base = { contentHtml: "<p>미리보기</p>", authorName: "학생", createdAt: new Date() };
  await render(context, <ul>
    <MixsetFeedbackCard post={{ ...base, id: "link", title: "링크 믹스셋", mediaUrl: "https://www.youtube.com/watch?v=aqz-KE-bpKQ", mediaObjectId: null }} />
    <MixsetFeedbackCard post={{ ...base, id: "audio", title: "오디오 믹스셋", mediaUrl: "/api/media/audio-1", mediaObjectId: "audio-1" }} />
    <MixsetFeedbackCard post={{ ...base, id: "none", title: "빈 믹스셋", mediaUrl: null, mediaObjectId: null }} />
  </ul>);
  assert.equal(browser.document.querySelectorAll("video, iframe").length, 0, "목록을 열 때 외부 플레이어를 만들지 않는다");
  assert.equal(browser.document.querySelectorAll("audio").length, 0, "목록 줄은 자체 오디오 요소를 두지 않는다");
  assert.equal(button("오디오 믹스셋 재생").getAttribute("aria-pressed"), "false");
  await press("오디오 믹스셋 재생");
  const shared = playerStore.getPlayerState();
  assert.equal(shared.track?.key, "audio", "누르면 공용 곡(미니 플레이어)으로 시작한다");
  assert.equal(shared.track?.url, "/api/media/audio-1");
  assert.equal(shared.track?.mediaObjectId, "audio-1");
  assert.equal(shared.owner, "persistent");
  const toggle = button("링크 믹스셋 플레이어");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  await press("링크 믹스셋 플레이어");
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  const panel = browser.document.getElementById(toggle.getAttribute("aria-controls") ?? "");
  assert.ok(panel?.querySelector("video"));
  assert.equal(browser.document.querySelectorAll("video").length, 1);
  await press("링크 믹스셋 플레이어");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal(browser.document.querySelectorAll("video").length, 0);
  assert.match(browser.document.body.textContent ?? "", /재생할 매체 없음/u);
  assert.equal((browser.document.body.textContent?.match(/재생할 매체 없음/gu) ?? []).length, 1);
});

test("믹스셋 링크 줄과 하단 미니 플레이어(YouTube)는 실제 재생을 시작한 쪽만 소리를 내고 나머지 iframe을 멈춘다", async (context) => {
  playerStore.resetPlayerForTests();
  context.after(() => playerStore.resetPlayerForTests());
  // 휴대폰 폭: 작은 창은 화면 밖에 있으므로 focus·보조기기에서 빠진다.
  const originalMatchMedia = browser.matchMedia.bind(browser);
  browser.matchMedia = ((query: string) => (query === "(max-width: 767.98px)"
    ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} }
    : originalMatchMedia(query))) as typeof browser.matchMedia;
  context.after(() => { browser.matchMedia = originalMatchMedia; });
  const base = { contentHtml: "<p>미리보기</p>", authorName: "학생", createdAt: new Date() };
  await render(context, <>
    <ul>
      <MixsetFeedbackCard post={{ ...base, id: "row-a", title: "줄 A", mediaUrl: "https://www.youtube.com/watch?v=aaaaaaaaaaa", mediaObjectId: null }} />
      <MixsetFeedbackCard post={{ ...base, id: "row-b", title: "줄 B", mediaUrl: "https://www.youtube.com/watch?v=bbbbbbbbbbb", mediaObjectId: null }} />
    </ul>
    <PersistentPlayerHost />
  </>);
  const fire = async (video: unknown, type: "play" | "pause" | "loadedmetadata") => {
    assert.ok(video);
    await act(async () => { (video as EventTarget).dispatchEvent(new browser.Event(type) as unknown as Event); });
    await settle();
  };
  const miniVideo = () => browser.document.querySelector('[aria-label="YouTube 작은 창"] video');
  const rowVideo = (title: string) => browser.document.getElementById(button(`${title} 플레이어`).getAttribute("aria-controls") ?? "")?.querySelector("video");

  // 게시물 화면을 떠나 미니 플레이어가 YouTube를 이어 재생하는 상태.
  await act(async () => playerStore.startTrack({ key: "post-yt", kind: "youtube", url: "https://www.youtube.com/watch?v=ccccccccccc", title: "이어 듣기", subtitle: "학생", href: "/community/post-yt", mediaObjectId: null }));
  await settle();
  // metadata가 오면 넘겨받은 위치(resume)로 옮겨 재생한다.
  await fire(miniVideo(), "loadedmetadata");
  assert.equal(miniVideo()?.getAttribute("data-playing"), "true", "재생 이벤트를 받기 전에 재생을 요청한다");
  await fire(miniVideo(), "play");
  assert.equal(miniVideo()?.getAttribute("data-playing"), "true");
  assert.ok(button("일시정지"));
  const smallWindow = browser.document.querySelector('[aria-label="YouTube 작은 창"]');
  assert.ok(smallWindow?.hasAttribute("inert"), "휴대폰에서 화면 밖 작은 창은 Tab으로 들어가지 않는다");
  assert.equal(smallWindow?.getAttribute("aria-hidden"), "true");

  // 줄 A를 열기만 하고(자동 재생이 막힘) 재생이 시작되지 않으면 미니 플레이어는 그대로다.
  await press("줄 A 플레이어");
  assert.equal(miniVideo()?.getAttribute("data-playing"), "true", "실제 재생 전에는 미니 플레이어를 멈추지 않는다");
  await fire(rowVideo("줄 A"), "play");
  assert.equal(miniVideo()?.getAttribute("data-playing"), "false", "줄 A가 재생을 시작하면 미니 플레이어 iframe이 실제로 멈춘다");
  assert.ok(button("재생"), "미니 버튼도 재생으로 바뀐다");

  // 멈춘 채 위치만 옮기면(키보드 화살표) 재생이 시작되지 않는다.
  await act(async () => { playerStore.dispatchPlayer({ type: "progress", key: "post-yt", duration: 600 }); });
  await settle();
  const slider = browser.document.querySelector('section[aria-label="이어 듣기 플레이어"] [role="slider"]');
  assert.ok(slider);
  await act(async () => { slider.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); });
  await settle();
  assert.ok(Number(slider.getAttribute("aria-valuenow")) > 0, "위치는 옮긴다");
  assert.equal(miniVideo()?.getAttribute("data-playing"), "false", "멈춘 채 옮기면 재생을 시작하지 않는다");
  assert.equal(playerStore.getPlayerState().playing, false);

  await press("줄 B 플레이어");
  await fire(rowVideo("줄 B"), "play");
  assert.equal(rowVideo("줄 A")?.getAttribute("data-playing"), "false", "줄 B가 시작하면 줄 A가 멈춘다");
  assert.equal(rowVideo("줄 B")?.getAttribute("data-playing"), "true");

  await press("재생");
  assert.equal(miniVideo()?.getAttribute("data-playing"), "true");
  assert.equal(rowVideo("줄 B")?.getAttribute("data-playing"), "false", "미니 플레이어가 다시 재생하면 줄 B가 멈춘다");
});

test("community shows the server-loaded list first and explains a board without channels", async (context) => {
  const requests: string[] = [];
  loadCommunityPage = async ({ boardType, category }) => {
    requests.push(boardType === "GENERAL" ? `GENERAL:${category}` : boardType);
    return { posts: [], nextCursor: null };
  };
  context.after(() => { loadCommunityPage = async () => ({ posts: [], nextCursor: null }); });
  const category = { id: "category-1", slug: "general", name: "자유", description: null, sortOrder: 0, createdAt: null };
  const post = {
    id: "post-1", authorId: "student-1", category: "general", boardType: "GENERAL" as const, audience: "ALL" as const, isPinned: false,
    mediaUrl: null, mediaObjectId: null, title: "레슨 후기", contentHtml: "<p>오늘 배운 것</p>",
    createdAt: new Date(), updatedAt: new Date(), deletedAt: null, version: 1,
    authorName: "학생", commentCount: 2, readCount: null,
  };
  const previousUrl = browser.location.href;
  context.after(() => browser.history.replaceState({}, "", previousUrl));
  browser.history.replaceState({}, "", "/community?boardType=GENERAL&category=general");
  const root = await render(context, <CommunityClient isAdmin={false} initial={{ boardType: "GENERAL", category: "general", categories: [category], posts: [post], nextCursor: null }} />);
  assert.match(browser.document.body.textContent ?? "", /레슨 후기/u);
  assert.doesNotMatch(browser.document.body.textContent ?? "", /아직 게시물이 없습니다/u);
  assert.equal(requests.length, 0, "server list is not fetched again on mount");
  assert.match(browser.document.body.textContent ?? "", /댓글 2/u, "the list row shows the comment count");
  // 게시판과 자유 게시판 채널은 한 줄(nav)에 있다. 채널 칩 줄을 따로 두지 않는다.
  assert.equal(browser.document.querySelector('[role="group"][aria-label="채널"]'), null);
  assert.equal(
    [...browser.document.querySelectorAll('nav[aria-label="게시판"] a')].find((anchor) => anchor.textContent === "#자유")?.getAttribute("aria-current"),
    "page",
  );

  // 게시판 탭은 주소를 가진 링크다. 같은 화면에서 주소만 바꾸고 목록을 다시 읽는다.
  const openBoard = async (label: string) => {
    const tab = [...browser.document.querySelectorAll('nav[aria-label="게시판"] a')].find((anchor) => anchor.textContent === label);
    assert.ok(tab, `board tab: ${label}`);
    await act(async () => { tab.dispatchEvent(new browser.MouseEvent("click", { button: 0, bubbles: true, cancelable: true })); });
    await settle();
  };
  await openBoard("믹스셋");
  assert.deepEqual(requests, ["FEEDBACK"]);
  assert.equal(new URL(browser.location.href).searchParams.get("boardType"), "FEEDBACK");
  assert.equal([...browser.document.querySelectorAll('nav[aria-label="게시판"] a')].find((anchor) => anchor.textContent === "믹스셋")?.getAttribute("aria-current"), "page");
  assert.match(browser.document.body.textContent ?? "", /공유된 믹스셋이 없습니다/u);

  // 응답 전에 이미 받은 목록으로 돌아오면 취소된 요청 때문에 skeleton에 머물지 않는다.
  const pendingAnnouncements = Promise.withResolvers<Awaited<ReturnType<typeof loadCommunityPage>>>();
  loadCommunityPage = async ({ boardType }) => { requests.push(boardType); return pendingAnnouncements.promise; };
  await openBoard("공지");
  assert.ok(browser.document.querySelector('[aria-label="게시물을 불러오는 중"]'));
  await openBoard("믹스셋");
  assert.equal(browser.document.querySelector('[aria-label="게시물을 불러오는 중"]'), null);
  assert.match(browser.document.body.textContent ?? "", /공유된 믹스셋이 없습니다/u);
  pendingAnnouncements.resolve({ posts: [], nextCursor: null });
  await settle();
  assert.match(browser.document.body.textContent ?? "", /공유된 믹스셋이 없습니다/u);

  // 채널이 하나도 없으면 주소에 게시판이 없는 첫 화면은 막다른 자유 게시판 대신 믹스셋을 연다(B-13).
  assert.equal(defaultCommunityBoardType(null, 0), "FEEDBACK");
  assert.equal(defaultCommunityBoardType("GENERAL", 0), "GENERAL");
  assert.equal(defaultCommunityBoardType(null, 1), "GENERAL");
  browser.history.replaceState({}, "", "/community");
  await act(async () => root.render(<CommunityClient key="no-channel" isAdmin={false} initial={{ boardType: "FEEDBACK", category: "", categories: [], posts: [], nextCursor: null }} />));
  await settle();
  assert.equal([...browser.document.querySelectorAll('nav[aria-label="게시판"] a')].find((anchor) => anchor.textContent === "믹스셋")?.getAttribute("aria-current"), "page");
  assert.doesNotMatch(browser.document.body.textContent ?? "", /아직 열린 채널이 없습니다/u);

  // 주소로 자유 게시판을 고르면 채널이 없다는 안내와 관리자의 채널 추가 링크를 보인다.
  browser.history.replaceState({}, "", "/community?boardType=GENERAL");
  await act(async () => root.render(<CommunityClient key="empty" isAdmin initial={{ boardType: "GENERAL", category: "", categories: [], posts: [], nextCursor: null }} />));
  await settle();
  assert.ok([...browser.document.querySelectorAll("a")].some((anchor) => anchor.getAttribute("href") === "/dashboard/admin/categories" && anchor.textContent === "채널 추가하기"));
  assert.equal([...browser.document.querySelectorAll("a")].some((anchor) => anchor.textContent === "새 글"), false);
});

test("공지 고정을 바꾸면 목록을 다시 받아 표시와 version이 맞고, 이어서 다시 바꿔도 충돌하지 않는다", async (context) => {
  const pinCalls: unknown[][] = [];
  const announcement = (isPinned: boolean, version: number) => ({
    id: "notice-1", authorId: "admin-1", category: "", boardType: "ANNOUNCEMENT" as const, audience: "ALL" as const, isPinned,
    mediaUrl: null, mediaObjectId: null, title: "휴강 안내", contentHtml: "<p>다음 주는 쉽니다</p>",
    createdAt: new Date(), updatedAt: new Date(), deletedAt: null, version, authorName: "Stann", commentCount: 0, readCount: null,
  });
  // 서버는 고정을 바꿀 때마다 version을 올린다.
  let stored = announcement(false, 1);
  togglePin = async (...args) => {
    pinCalls.push(args);
    if (args[3] !== stored.version) return { success: false, error: "다른 화면에서 이 게시물이 먼저 변경되었습니다." };
    stored = announcement(args[1], stored.version + 1);
    return { success: true };
  };
  loadCommunityPage = async () => ({ posts: [stored], nextCursor: null });
  context.after(() => {
    togglePin = async () => ({ success: true });
    loadCommunityPage = async () => ({ posts: [], nextCursor: null });
  });
  const previousUrl = browser.location.href;
  context.after(() => browser.history.replaceState({}, "", previousUrl));
  browser.history.replaceState({}, "", "/community?boardType=ANNOUNCEMENT");
  await render(context, <CommunityClient isAdmin initial={{ boardType: "ANNOUNCEMENT", category: "", categories: [], posts: [stored], nextCursor: null }} />);

  await press("고정: 휴강 안내");
  assert.ok(button("고정 해제: 휴강 안내"), "고정한 뒤에는 고정 해제로 보인다");
  await press("고정 해제: 휴강 안내");
  assert.ok(button("고정: 휴강 안내"));
  assert.deepEqual(pinCalls.map((args) => [args[1], args[3]]), [[true, 1], [false, 2]], "두 번째 변경은 새 version으로 보낸다");
  assert.equal(browser.document.querySelector('[role="alert"]'), null);
});

test("community load-more appends the next page once and stops at the last page", async (context) => {
  const cursors: (string | null | undefined)[] = [];
  const makePost = (index: number) => ({
    id: `post-${index}`, authorId: "student-1", category: "general", boardType: "GENERAL" as const, audience: "ALL" as const, isPinned: false,
    mediaUrl: null, mediaObjectId: null, title: `기록 ${index}`, contentHtml: "<p>본문</p>",
    createdAt: new Date(), updatedAt: new Date(), deletedAt: null, version: 1, authorName: "학생", commentCount: 0, readCount: null,
  });
  loadCommunityPage = async ({ cursor }) => {
    cursors.push(cursor);
    // 같은 게시물이 다시 와도 한 번만 보인다.
    return { posts: [makePost(2), makePost(3)], nextCursor: null };
  };
  context.after(() => { loadCommunityPage = async () => ({ posts: [], nextCursor: null }); });
  const previousUrl = browser.location.href;
  context.after(() => browser.history.replaceState({}, "", previousUrl));
  browser.history.replaceState({}, "", "/community?boardType=GENERAL&category=general");
  const category = { id: "category-1", slug: "general", name: "자유", description: null, sortOrder: 0, createdAt: null };
  const root = await render(context, <CommunityClient isAdmin={false} initial={{ boardType: "GENERAL", category: "general", categories: [category], posts: [makePost(1), makePost(2)], nextCursor: "cursor-1" }} />);
  // "더 보기"가 설명으로 가리키는 표시 개수 안내(useId).
  const listCount = () => {
    const more = [...browser.document.querySelectorAll("button")].find((element) => element.textContent === "게시물 더 보기");
    const id = more?.getAttribute("aria-describedby");
    return id ? browser.document.getElementById(id) : null;
  };
  assert.match(listCount()?.textContent ?? "", /2개/u);
  await press("게시물 더 보기");
  assert.deepEqual(cursors, ["cursor-1"]);
  const titles = [...browser.document.querySelectorAll("a")].map((anchor) => anchor.textContent ?? "").filter((text) => text.includes("기록"));
  assert.equal(titles.length, 3, "post-2 is not duplicated");
  assert.equal(listCount(), null, "no more button after the last page");

  // 탭을 연 채 서버 목록을 다시 받으면 새 글이 보이고, 이어 읽은 뒤쪽은 남는다.
  await act(async () => root.render(<CommunityClient isAdmin={false} initial={{ boardType: "GENERAL", category: "general", categories: [category], posts: [makePost(0), makePost(1)], nextCursor: "cursor-0" }} />));
  const refreshed = [...browser.document.querySelectorAll("a")].flatMap((anchor) => /기록 \d/u.exec(anchor.textContent ?? "")?.[0] ?? []);
  assert.deepEqual(refreshed, ["기록 0", "기록 1", "기록 2", "기록 3"]);
  assert.equal(listCount(), null, "이어 읽은 끝 위치를 되돌리지 않는다");
});

test("댓글 칸은 5,000자에서 멈추고 4,500자부터 글자 수를 보이며, 잘린 붙여넣기는 따로 알린다", async (context) => {
  browser.localStorage.clear();
  await render(context, <PostDetailClient postId="limit-post" post={mixsetPost("limit-post", { mediaUrl: null, mediaObjectId: null }, "GENERAL")} initialCommentList={[]} currentUserId="student-limit" isAdmin={false} returnTo="/community" />);
  const input = browser.document.querySelector('input[name="content"]');
  assert.ok(input instanceof browser.HTMLInputElement);
  const lengthLine = () => {
    const ids = (input.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean);
    return ids.map((id) => browser.document.getElementById(id)).find((element) => element?.getAttribute("role") === "status") ?? null;
  };
  await fill("content", "가".repeat(4_499));
  assert.equal(lengthLine(), null, "4,500자 전에는 글자 수를 보이지 않는다");
  assert.doesNotMatch(browser.document.body.textContent ?? "", /\/ 5,000/u);

  await fill("content", "가".repeat(4_812));
  assert.equal(lengthLine()?.textContent, "4,812 / 5,000");
  assert.doesNotMatch(lengthLine()?.className ?? "", /text-destructive/u);

  await fill("content", "가".repeat(5_000));
  assert.equal(lengthLine()?.textContent, "5,000 / 5,000 · 더 입력할 수 없습니다.");
  assert.match(lengthLine()?.className ?? "", /text-destructive/u);

  await fill("content", "가".repeat(5_001));
  assert.equal(input.value.length, 5_000, "한 글자 더 쳐도 늘지 않는다");
  assert.equal(lengthLine()?.textContent, "5,000 / 5,000 · 더 입력할 수 없습니다.");

  await fill("content", "나".repeat(5_300));
  assert.equal(input.value, "나".repeat(5_000), "붙여넣은 글은 앞에서부터 5,000자까지만 들어간다");
  assert.equal(lengthLine()?.textContent, "5,000 / 5,000 · 5,000자까지만 들어갔습니다.");

  await fill("content", "나".repeat(4_600));
  assert.equal(lengthLine()?.textContent, "4,600 / 5,000", "줄이면 평소 글자 수로 돌아온다");
});
