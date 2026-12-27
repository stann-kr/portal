"use client";

import { useState } from "react";
import type { UnifiedItem, UnifiedItemType } from "@/lib/utils/unifiedItemUtils";
import { UnifiedItemDetailPanel, type UnifiedItemChangeHandlers } from "./UnifiedItemDetailPanel";
import { AllItemsLayout } from "./AllItemsLayout";

interface AllItemsViewProps extends UnifiedItemChangeHandlers {
  items: UnifiedItem[];
  returnTo: string;
  showSpaceContext: boolean;
  /** 관리자 일정 "전체 학생": 제목 옆에 학생 이름 칩. */
  showStudentChip?: boolean;
  initialType?: UnifiedItemType | null;
  onInitialTypeCleared?: () => void;
}

export function AllItemsView({
  items,
  returnTo,
  showSpaceContext,
  showStudentChip = false,
  initialType = null,
  onInitialTypeCleared,
  canManageEvents,
  canManageLessons,
  onItemUpdated,
  onItemRemoved,
  viewer,
}: AllItemsViewProps) {
  const [selectedItem, setSelectedItem] = useState<UnifiedItem | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);

  const openItem = (item: UnifiedItem) => {
    setSelectedItem(item);
    setPanelOpen(true);
  };

  return (
    <AllItemsLayout
      items={items}
      showSpaceContext={showSpaceContext}
      showStudentChip={showStudentChip}
      initialType={initialType}
      onInitialTypeCleared={onInitialTypeCleared}
      onOpen={openItem}
    >
      {/* 상세 패널 */}
      <UnifiedItemDetailPanel
        item={selectedItem}
        items={items}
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
    </AllItemsLayout>
  );
}
