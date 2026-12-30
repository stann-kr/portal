/** 보기 전환 때 화면 위에 걸쳐 있던 원문 블록을 기준으로 삼는다. */
export function readingAnchor(content: HTMLElement, top: number) {
  // 단계 시작 위로 앞 장의 마지막 줄이 살짝 남아도 새 제목을 우선한다.
  const steps = Array.from(content.querySelectorAll<HTMLElement>("[data-guide-step]:not([hidden])"));
  const current = steps.find((item) => item.getBoundingClientRect().bottom > top + 112) ?? steps.at(-1);
  if (!current) return null;
  const blocks = current.querySelectorAll<HTMLElement>("[data-block-id]");
  for (const block of blocks) {
    const bounds = block.getBoundingClientRect();
    if (!bounds.height || bounds.bottom <= top || block.closest("[hidden]")) continue;
    if (block.closest("[data-figure-index]") && block.closest("[data-guide-figures]")!.getBoundingClientRect().top < top - 20) continue;
    if (block.matches("table, ul, ol, li, tr, td, th") && block.querySelector("[data-block-id]")) continue;
    const step = Number(block.closest<HTMLElement>("[data-guide-step]")?.dataset.guideStep);
    return { id: block.dataset.blockId!, top: bounds.top, step };
  }
  return null;
}

/** 가로로만 이동한다. 질문과 해시는 세로 위치를 따로 정한다. */
export function revealCurrentStep(row: HTMLElement) {
  const current = row.querySelector<HTMLElement>('[aria-current="step"]');
  if (!current || row.scrollWidth <= row.clientWidth) return;
  const box = row.getBoundingClientRect();
  const tab = current.getBoundingClientRect();
  if (tab.left < box.left || tab.right > box.right) {
    row.scrollLeft += tab.left - box.left - Math.max(0, (box.width - tab.width) / 2);
  }
}

/** 보통은 문서가, 나란히 보기에서는 그 칸이 세로로 움직인다. */
export function scrollGuide(element: Element, distance: number) {
  (element.closest(".work-split > *") ?? window).scrollBy(0, distance);
}
