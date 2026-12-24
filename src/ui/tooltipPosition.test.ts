import { describe, expect, it } from 'vitest';
import { tooltipPosition } from './tooltipPosition';

const screen = { width: 800, height: 600 };
const tip = { width: 100, height: 30 };

describe('where a tooltip goes (#781)', () => {
  it('sits above the element, centred', () => {
    const at = tooltipPosition({ left: 300, top: 200, width: 60, height: 20 }, tip, screen);
    expect(at).toEqual({ left: 280, top: 200 - 6 - 30 });
  });

  it('goes below when there is no room above', () => {
    const at = tooltipPosition({ left: 300, top: 10, width: 60, height: 20 }, tip, screen);
    expect(at.top).toBe(10 + 20 + 6);
  });

  it('stays inside the left and right edges', () => {
    expect(tooltipPosition({ left: 0, top: 200, width: 10, height: 20 }, tip, screen).left).toBe(4);
    expect(tooltipPosition({ left: 795, top: 200, width: 5, height: 20 }, tip, screen).left).toBe(800 - 4 - 100);
  });

  it('keeps a tip wider than the screen at the left edge', () => {
    const at = tooltipPosition({ left: 50, top: 200, width: 20, height: 20 }, { width: 400, height: 30 }, { width: 300, height: 600 });
    expect(at.left).toBe(4);
  });
});
