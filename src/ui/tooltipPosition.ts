export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

const GAP = 6;
const MARGIN = 4;

/** Where a tooltip goes (#781): above the element, below it when there is no room above, and always inside the screen. */
export function tooltipPosition(anchor: Box, tip: Size, viewport: Size): { left: number; top: number } {
  const roomAbove = anchor.top - GAP - tip.height >= MARGIN;
  const top = roomAbove ? anchor.top - GAP - tip.height : anchor.top + anchor.height + GAP;
  const centred = anchor.left + anchor.width / 2 - tip.width / 2;
  const right = viewport.width - MARGIN - tip.width;
  const left = Math.max(MARGIN, Math.min(centred, right));
  return { left, top };
}
