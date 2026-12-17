/**
 * @file plate.ts
 * @description 판(plate)별 누름 톤 class(terminal-web의 판마다 --hi·--control·--control-hi 규칙을 포털에 옮김, 2026-12-17).
 *
 * 판은 바탕·패널(bg-panel·bg-sidebar)·짝수 줄(even:bg-row·rows-alt)·키 톤 띠(bg-muted)·떠 있는 판(bg-surface-elevated)이다.
 * 판 바탕 utility가 `--plate-hi`·`--plate-key`·`--plate-key-hi`를 자기 값으로 바꾸므로(globals.css), 아래 class는
 * 어느 판 위에 놓여도 그 판과 구별되는 톤을 쓴다.
 *
 * - 누르는 줄: `PRESS_ROW_CLASS`. hover 톤이 바탕·줄무늬와 늘 다르고, hover 중인 줄 안의 키도 더 진한 톤으로 바뀐다.
 *   줄무늬 줄에 hover:bg-muted·hover:bg-row나 hover를 지우는 unset 값처럼 줄무늬와 같아질 수 있는 hover를 줄에 쓰지 않는다(check:ui).
 * - 보조 키: `KEY_CLASS`(= Button variant secondary·outline). 줄무늬 줄 위에서도 줄보다 진하다.
 * - 면 없는 조작(아이콘 버튼·ghost): `KEY_GHOST_CLASS`. hover하면 그 판의 키 톤.
 * - 떠 있는 메뉴 항목: `MENU_ITEM_HIGHLIGHT_CLASS`. 키보드·포인터로 고른 항목을 그 메뉴 판의 hi 톤으로.
 */

/** 누르는 줄(링크 줄·버튼 줄·hover로 알리는 목록 줄). 배경 utility(even:bg-row 등)와 함께 써도 hover가 이긴다. */
export const PRESS_ROW_CLASS = "press-row";

/** 보조 키: 지금 판의 키 톤, hover는 키 hover 톤. 글자는 글자색. */
export const KEY_CLASS = "bg-plate-key text-foreground hover:bg-plate-key-hi";

/** 면 없는 조작: hover하면 지금 판의 키 톤. */
export const KEY_GHOST_CLASS = "hover:bg-plate-key";

/** 떠 있는 메뉴 안에서 고른 항목(Radix data-highlighted). */
export const MENU_ITEM_HIGHLIGHT_CLASS = "data-[highlighted]:bg-plate-hi";
