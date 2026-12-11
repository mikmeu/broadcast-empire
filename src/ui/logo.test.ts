import { describe, expect, it } from 'vitest';
import { LOGO_FONTS, LOGO_SHAPE_LABELS, PLAYER_LOGO_SHAPES } from '../config/names';
import { LOGO_ART } from './logo';

describe('logo shapes and fonts (#735)', () => {
  it('draws every shape a player can pick', () => {
    for (const shape of PLAYER_LOGO_SHAPES) {
      expect(LOGO_ART[shape].d).toMatch(/^M/);
      expect(LOGO_SHAPE_LABELS[shape]).toBeTruthy();
    }
    expect(Object.keys(LOGO_ART).sort()).toEqual([...PLAYER_LOGO_SHAPES].sort());
  });

  it('labels every font', () => {
    expect(LOGO_FONTS.map((f) => f.id)).toEqual(['display', 'body', 'serif', 'mono']);
    for (const f of LOGO_FONTS) expect(f.label).toBeTruthy();
  });

  it('keeps the four shapes rivals draw from first in the player list', () => {
    expect(PLAYER_LOGO_SHAPES.slice(0, 4)).toEqual(['circle', 'square', 'diamond', 'shield']);
  });
});
