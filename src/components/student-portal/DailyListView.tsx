"use client";

import { useState } from "react";
import { getItemDateKey } from "@/components/calendar/calendar-dates";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import { createDaySelection } from "@/lib/unified-item-views";
import type { CalendarQuickCreateSelection } from "@/lib/calendar-quick-create";
import { UnifiedItemDetailPanel, type UnifiedItemChangeHandlers } from "./UnifiedItemDetailPanel";
import {
  CalendarQuickCreate,
  canUseQuickCreate,
  getQuickCreateAnchor,
  type CalendarQuickCreateOptions,
} from "@/components/calendar/CalendarQuickCreate";
import { DailyListLayout, type DailyListLayoutProps } from "./DailyListLayout";

interface DailyListViewProps extends Omit<DailyListLayoutProps, "onCreate" | "onOpen">, UnifiedItemChangeHandlers {
  quickCreate?: CalendarQuickCreateOptions;
  returnTo: string;
}

export function DailyListView({
  returnTo,
  quickCreate,
  canManageEvents,
  canManageLessons,
  onItemUpdated,
  onItemRemoved,
  viewer,
  ...list
}: DailyListViewProps) {
  const { onSelectedDateChange: setSelectedDay, showSpaceContext } = list;
  const [selectedItem, setSelectedItem] = useState<UnifiedItem | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [quick, setQuick] = useState<{
    selection: CalendarQuickCreateSelection;
    anchor: { x: number; y: number } | null;
    returnFocus: HTMLElement | null;
  } | null>(null);

  const openItem = (item: UnifiedItem) => {
    setSelectedDay(getItemDateKey(item));
    setSelectedItem(item);
    setPanelOpen(true);
  };

  const openQuickCreate = (dateKey: string, trigger: HTMLElement) => {
    setSelectedDay(dateKey);
    setQuick({ selection: createDaySelection(dateKey), anchor: getQuickCreateAnchor(trigger), returnFocus: trigger });
  };

  const quickCreatePanel = quick && quickCreate ? (
    <CalendarQuickCreate
      selection={quick.selection}
      anchor={quick.anchor}
      options={quickCreate}
      onCreated={(item) => onItemUpdated?.(item)}
      onClose={() => {
        const target = quick.returnFocus;
        setQuick(null);
        target?.focus({ preventScroll: true });
      }}
    />
  ) : null;

  return (
    <>
      <DailyListLayout
        {...list}
        onOpen={openItem}
        onCreate={canUseQuickCreate(quickCreate) ? openQuickCreate : undefined}
      />
      {quickCreatePanel}

      {/* 상세 패널 */}
      <UnifiedItemDetailPanel
        item={selectedItem}
        open={panelOpen}
        onOpenChange={setPanelOpen}
        onItemChange={setSelectedItem}
        returnTo={returnTo}
        showSpaceContext={showSpaceContext}
        canManageEvents={canManageEvents}
        canManageLessons={canManageLessons}
        onItemUpdated={onItemUpdated}
        onItemRemoved={onItemRemoved}
        viewer={viewer}
      />
    </>
  );
}
