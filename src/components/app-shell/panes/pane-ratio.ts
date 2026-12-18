export const INITIAL_PRIMARY_RATIO = 55;
export const PANE_DIVIDER_REM = 1;

export function paneRatioBounds(width: number, rem: number) {
  const available = width - PANE_DIVIDER_REM * rem;
  if (available < 52.5 * rem || rem <= 0) return { min: 55, max: 55, available: 0 };
  return { min: 3000 * rem / available, max: 100 - 2250 * rem / available, available };
}

export function workPaneRatioBounds(width: number, rem: number) {
  const available = width - PANE_DIVIDER_REM * rem;
  if (rem <= 0 || available < 60 * rem) return { min: 50, max: 50, available: 0 };
  const min = (3000 * rem) / available;
  return { min, max: 100 - min, available };
}

export function clampPaneRatio(ratio: number, bounds: ReturnType<typeof paneRatioBounds>) {
  return Math.min(bounds.max, Math.max(bounds.min, Number.isFinite(ratio) ? ratio : INITIAL_PRIMARY_RATIO));
}
