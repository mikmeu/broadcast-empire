// The plants and paintings of #766 (0.26.0) in the furniture editor's picture.
// npm run screenshot -- scripts/shots/decorations.ts   (into dist/shots/, which git leaves out)

import type { Shot } from './shot';

const piece = (name: string, label: RegExp): Shot => ({
  name,
  file: `dist/shots/decorations-${name}.png`,
  settle: 4000,
  prepare: async (page) => {
    await page.addInitScript(() => {
      const none = async () => [];
      (window as unknown as { desktop: unknown }).desktop = {
        platform: 'linux',
        version: '0.0.0',
        saves: { folder: async () => '', showFolder: async () => {}, list: none, read: async () => null, write: async () => {}, remove: async () => {} },
        mods: { folder: async () => '', showFolder: async () => {}, list: none, read: async () => null, write: async () => {}, remove: async () => {}, importFile: async () => null, exportFile: async () => false },
        onClosing: () => {},
        close: () => {},
      };
    });
    await page.reload();
    await page.getByRole('button', { name: /Furniture editor/ }).click();
    await page.getByRole('button', { name: label }).first().click();
  },
});

const shots: Shot[] = [
  piece('rubber-plant', /^Rubber plant/),
  piece('cactus', /^Cactus/),
  piece('watercolour', /^Watercolour/),
  piece('concert-poster', /^Concert poster/),
  piece('oil-landscape', /^Oil landscape/),
  piece('print', /^Framed print/),
];

export default shots;
