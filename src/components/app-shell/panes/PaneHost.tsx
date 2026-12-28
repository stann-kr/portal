"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { pushInApp } from "../NavigationProgress";
import { NoteMountBudget, NoteMountBudgetContext } from "../tabs/note-mount-budget";
import { WorkspaceBar, WorkspaceHost, useWorkspace } from "../tabs/WorkspaceHost";
import type { WorkRoute } from "../tabs/RouteEntry";
import type { TabId, WorkTab } from "../tabs/tab-state";
import { PaneControlsContext } from "./pane-controls";
import { PaneGuards } from "./pane-guards";
import { PaneLeavePanel } from "./PaneLeavePanel";
import { NoteResourceOwners } from "./resource-owners";
import { usePaneNavigation } from "./usePaneNavigation";
import { workPaneRatioBounds } from "./pane-ratio";
import { workDayMemoHref } from "@/lib/work-note-links";
import { LegacyPaneHost, type PaneHostProps } from "./LegacyPaneHost";

// Switch-off rollback still has the original note/memo lane. The normal
// host has no secondary reducer, reference fetch or editor.

export function PaneHost(props: PaneHostProps) {
  // 학생은 스위치 하나로 새 호스트를 켠다. 끄면 옛 단일 화면 그대로이고, 하루 메모와 보조 칸은 어느 쪽에도 없다.
  if (props.role === "student") {
    return props.workTabsEnabled && props.workDocumentsEnabled
      ? <WorkPaneHost {...props} workMemosEnabled={false} adminWorkspaceEnabled={false} />
      : <LegacyPaneHost {...props} enabled={false} workTabsEnabled={false} />;
  }
  if (props.enabled && props.workTabsEnabled && props.workDocumentsEnabled && props.workMemosEnabled) {
    return <WorkPaneHost {...props} />;
  }
  return <LegacyPaneHost {...props} />;
}

function WorkPaneHost({ role = "admin", guideHidden, workMemosEnabled, className, fallback, actorId, workSplitEnabled, adminWorkspaceEnabled, pathname = "", search = "", workTabSlot, onFoldSidebar, onCompactReference, onWorkMenu, children }: PaneHostProps) {
  const host = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const deferred = useRef<(() => void) | null>(null);
  const afterComposition = useCallback((run: () => void) => {
    if (composing.current) deferred.current = run;
    else run();
  }, []);
  const finishComposition = () => {
    composing.current = false;
    const run = deferred.current;
    deferred.current = null;
    run?.();
  };
  const [budget] = useState(() => new NoteMountBudget());
  const [measuredSplitBounds, setSplitBounds] = useState<ReturnType<typeof workPaneRatioBounds> | null>(null);
  const splitBounds = measuredSplitBounds ?? workPaneRatioBounds(0, 16);
  const [splitFitsFolded, setSplitFitsFolded] = useState(false);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setSplitBounds(workPaneRatioBounds(element.clientWidth, rem));
      setSplitFitsFolded(workPaneRatioBounds(element.clientWidth + 11 * rem, rem).available > 0);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => { onCompactReference?.(null); }, [onCompactReference]);
  const canPark = useRef<(tab: WorkTab<WorkRoute>) => boolean>(() => false);
  const preserveRevoked = useRef<(tab: WorkTab<WorkRoute>) => void>(() => {});
  const workspace = useWorkspace({ role, guideClosed: guideHidden, enabled: true, actorId, pathname, search, afterComposition,
    splitEnabled: workSplitEnabled, documentsEnabled: true, memosEnabled: workMemosEnabled, adminEnabled: adminWorkspaceEnabled,
    composing: () => composing.current, canPark: (tab) => canPark.current(tab), preserveRevoked: (tab) => preserveRevoked.current(tab),
    onClose: () => {}, ownsReference: () => false,
  });
  const navigation = usePaneNavigation(true, false, pushInApp, undefined, {
    intercept: workspace.intercept, supportsWorkLink: workspace.supportsWorkLink, preserveReference: workspace.preserveReference,
  });
  const { register } = navigation;
  useLayoutEffect(() => {
    canPark.current = (tab) => navigation.canPark(tab.id);
    preserveRevoked.current = (tab) => navigation.preserveRevoked(tab.id, false);
  });
  const guards = useMemo(() => ({ side: "primary" as const, register }), [register]);
  const current = useRef(workspace);
  useLayoutEffect(() => { current.current = workspace; }, [workspace]);
  const canSplit = splitBounds.available > 0;
  const workSplit = Boolean(canSplit && workspace.pair && !workspace.failed && !workspace.capacityBlocked &&
    (workspace.active ? workspace.pair.includes(workspace.active.id) : workspace.pendingResource));
  const openWorkBeside = useCallback((href: string, source?: TabId) => {
    current.current.launchBeside(href, canSplit && Boolean(workSplitEnabled), source);
  }, [canSplit, workSplitEnabled]);
  const focusMemo = useCallback((studentId: string, date: string) => {
    const instance = current.current;
    const path = workDayMemoHref(studentId, date);
    const tab = instance.state.tabs.find((item) => item.entry && item.href.split("?")[0] === path);
    if (!tab) return false;
    instance.select(tab.id);
    return true;
  }, []);
  const controls = useMemo(() => ({ split: workSplit, referenceVisible: false, workReferences: role === "admin", workMemos: workMemosEnabled,
    workBesideEnabled: workSplitEnabled, openWorkBeside, focusMemo }), [focusMemo, openWorkBeside, role, workMemosEnabled, workSplit, workSplitEnabled]);
  const workNotes = useMemo(() => new Set(workspace.state.tabs.flatMap((tab) => tab.resource.startsWith("note:") ? [tab.resource.slice(5)] : [])), [workspace.state.tabs]);
  const focusWorkNote = useCallback((id: string) => {
    const instance = current.current;
    const tab = instance.state.tabs.find((item) => item.resource === `note:${id}`);
    if (tab) instance.select(tab.id);
  }, []);
  const owners = useMemo(() => ({ secondaryId: null, workNotes, focusWorkNote }), [workNotes, focusWorkNote]);

  return <PaneControlsContext.Provider value={controls}>
    <NoteMountBudgetContext.Provider value={budget}>
      <div ref={host} className={className}>
        <WorkspaceBar onWorkMenu={onWorkMenu} workspace={workspace} mobileSlot={workTabSlot} canSplit={canSplit}
          onFoldForSplit={!canSplit && splitFitsFolded ? onFoldSidebar : undefined} />
        {navigation.interrupted ? <p role="status" className="bg-panel px-4 py-2 text-ui">저장 중 주소가 바뀌었습니다. 다시 이동해 주세요.</p> : null}
        {navigation.queuedNotification && !navigation.decision ? <div className="flex flex-wrap items-center gap-2 bg-panel px-4 py-2 text-ui">
          <span role="status">열지 않은 알림이 있습니다.</span>
          <Button type="button" variant="outline" size="sm" onClick={navigation.openQueuedNotification}>알림 화면 열기</Button>
          <Button type="button" variant="ghost" size="sm" onClick={navigation.dismissNotification}>알림 이동 닫기</Button>
        </div> : null}
        <div className="pane-host" data-pane-layout="single" data-work-tabs={workspace.showWorkTabs ? (workTabSlot ? "topbar" : "row") : undefined}
          onCompositionStartCapture={() => { composing.current = true; }} onCompositionEndCapture={finishComposition}>
          <div ref={primary} id="portal-primary-pane" tabIndex={-1} className="pane-primary">
            <PaneGuards.Provider value={guards}>
              <NoteResourceOwners.Provider value={owners}>
                <WorkspaceHost workspace={workspace} register={register} fallback={fallback} primary={primary} splitBounds={splitBounds} splitMeasured={measuredSplitBounds !== null} canSplit={canSplit}>
                  {children}
                </WorkspaceHost>
              </NoteResourceOwners.Provider>
            </PaneGuards.Provider>
          </div>
        </div>
      </div>
      {navigation.decision ? <PaneLeavePanel labels={navigation.decision.labels} pending={navigation.saving} failed={navigation.failed}
        draftFailed={navigation.draftFailed} travelled={Boolean(navigation.decision.travelled)}
        logout={navigation.decision.intent === "logout"} closing={navigation.decision.intent === "tab" && !navigation.decision.href}
        offersLeave={navigation.decision.offersLeave} localNoteLeave={navigation.decision.localNoteLeave}
        localNoteMove={navigation.decision.intent === "tab" && Boolean(navigation.decision.href)}
        notificationQueued={Boolean(navigation.queuedNotification)} cancel={navigation.cancel}
        onConfirm={() => void navigation.confirm()} onLeave={navigation.leaveWithoutSaving} /> : null}
    </NoteMountBudgetContext.Provider>
  </PaneControlsContext.Provider>;
}
