// How a logo is drawn (#735): one path per shape in the 32×32 box, and where the initials sit in it.

import type { LogoShape } from '../sim/state';

export interface LogoArt {
  /** An SVG path in a 32×32 box. */
  d: string;
  /** Where the middle of the initials stands, down from the top. */
  textY: number;
  /** What the initials' size is multiplied by, so they fit inside the shape. */
  scale: number;
}

export const LOGO_ART: Record<LogoShape, LogoArt> = {
  circle: { d: 'M16 1a15 15 0 1 0 0 30a15 15 0 1 0 0-30Z', textY: 16.5, scale: 1 },
  square: { d: 'M6 1h20a5 5 0 0 1 5 5v20a5 5 0 0 1-5 5H6a5 5 0 0 1-5-5V6a5 5 0 0 1 5-5Z', textY: 16.5, scale: 1 },
  diamond: { d: 'M16 0 32 16 16 32 0 16Z', textY: 16.5, scale: 1 },
  shield: { d: 'M3 2h26v13c0 8-6 13-13 16C9 28 3 23 3 15Z', textY: 16.5, scale: 1 },
  hexagon: { d: 'M16 1 29 8.5v15L16 31 3 23.5v-15Z', textY: 16.5, scale: 1 },
  // A wide starburst with rounded points, so three letters fit.
  star: {
    d: 'M16 1.5 19.6 7.2 26 5.6 25.6 12.2 31 16 25.6 19.8 26 26.4 19.6 24.8 16 30.5 12.4 24.8 6 26.4 6.4 19.8 1 16 6.4 12.2 6 5.6 12.4 7.2Z',
    textY: 16.5,
    scale: 0.85,
  },
  // A screen with two antenna strokes; the initials sit on the screen.
  tv: {
    d: 'M10.6 1.4 16 6.2 21.4 1.4 22.6 2.8 18.6 6.4H26a5 5 0 0 1 5 5V25a5 5 0 0 1-5 5H6a5 5 0 0 1-5-5V11.4a5 5 0 0 1 5-5h7.4L9.4 2.8Z',
    textY: 18.3,
    scale: 0.9,
  },
  // A ribbon with notched ends, about 14 units tall.
  banner: { d: 'M1 9h30l-4 7 4 7H1l4-7Z', textY: 16.5, scale: 0.75 },
};

/** The font token each logo font is drawn in (styles.css, "Type"). */
export const LOGO_FONT_CLASS = (font: string | undefined): string => `logo-font-${font ?? 'display'}`;
