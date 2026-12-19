// Shared look (interface build spec, Design tokens): colours, sizes in pixels at 1920 by 1080, spacing, radii, the shadow.
// The design boards are drawn at 1440 by 810, so a board pixel is 4/3 of a game pixel.

/** The smallest sizes on a desktop screen, in game pixels (14, 14, 24 and 44 px on the boards). */
export const MIN = { text: 19, label: 19, title: 32, touch: 59 };
/** The smallest sizes on a phone (short side under 500 CSS px), in CSS pixels; `minFor` turns them into game pixels. */
export const PHONE_MIN = { text: 12, touch: 44 }; // text was 16: Gloria found phone text too big (review of 2026-12-17)

/**
 * The smallest sizes, in game pixels, on a screen of `w` by `h` CSS pixels: MIN, or on a phone PHONE_MIN at the scale the
 * canvas will have once the phone is turned to landscape (it fits 16:9 into the screen).
 */
export function minFor(w: number, h: number): typeof MIN {
  const short = Math.min(w, h), long = Math.max(w, h);
  if (short >= 500) return MIN;
  const k = 1920 / Math.min(long, (short * 16) / 9); // game pixels per CSS pixel
  const text = Math.max(MIN.text, Math.ceil(PHONE_MIN.text * k));
  return { text, label: text, title: Math.max(MIN.title, Math.ceil(text * 1.3)), touch: Math.max(MIN.touch, Math.ceil(PHONE_MIN.touch * k)) };
}

// shortcut: measured once when the game loads, so a window resized across 500 px keeps its first sizes; re-measure on resize if players report it.
/** The smallest sizes on this screen: MIN on a desktop, larger on a phone. Use these in the game; tests read MIN. */
export const UI = typeof window === 'undefined' ? MIN : minFor(window.innerWidth, window.innerHeight);
/** How much the shared components grow on this screen (1 on a desktop). */
export const K = UI.text / MIN.text;

/** A board size (1440 by 810) in game pixels on this screen: 4/3 of it, grown by K on a phone, rounded up so 14 stays 19. */
export const px = (board: number): number => Math.ceil((board * 4 * K) / 3 - 1e-9);

/** Reading and title sizes (18 and 32 px on the boards), never under this screen's minimum. */
export const TEXT = { body: Math.max(24, UI.text), title: Math.max(43, UI.title) };

export const PALETTE = {
  green: '#1f3b2d', // buttons, menu, bubbles, title bars
  mahogany: '#4a2419', // window frames, door tags
  oxblood: '#6b1f2a', // the one action colour: primary buttons, New tags, the menu badge
  clash: '#8e2533', // timeline clashes, wrong answers
  gilt: '#b8924a', // thin lines in frames, ticks, focus ring, clue glow
  giltLight: '#d9b66a', // speaker names in subtitles
  ivory: '#f1e8d4', // window paper
  ivoryLight: '#f7f0df', // cards on the paper, table rows
  ink: '#231a15', // body text on paper
  portraitBg: '#f6eee1', // behind every portrait
  scrim: 'rgba(20,14,10,.62)', // behind every window
  lockShade: 'rgba(28,20,15,.42)', // closed rooms on the map
  /** Text on green and mahogany (the boards' #EFE3C6). */
  paper: '#efe3c6',
  /** Old names, kept until nothing uses them. */
  wallDark: '#1f3b2d',
  wallLight: '#1f3b2d',
  gold: '#b8924a',
  cream: '#f1e8d4',
  carpet: '#6b1f2a',
  candle: '#d9b66a',
  moonDark: '#2f4c5e',
  moonLight: '#b9cfdc',
  cat: '#d9822b',
  catStripe: '#b5651a',
};

/** A '#rrggbb' colour as a number, for Phaser fills. */
export const hex = (s: string): number => parseInt(s.slice(1), 16);

/** Spacing runs on a 4 px step; radii are 4, 8 and 12 board px (buttons and chips, cards, bubbles). */
export const SPACE = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 };
export const RADIUS = { button: 5, card: 11, bubble: 16 };
/** The one shadow, on windows: 0 8px 24px rgba(0,0,0,.35) on the boards. */
export const SHADOW = { y: 11, blur: 32, color: 'rgba(0,0,0,.35)' };

/** Reading text in Source Serif 4, titles (24 board px and up) in Bodoni Moda, both self-hosted (decision of 2026-12-17, 12:37).
 * Georgia stands in if they fail to load; Chinese falls back to the system serif. */
export const SERIF = '"Source Serif 4", Georgia, "Times New Roman", "Songti SC", "Noto Serif SC", serif';
export const TITLE_SERIF = '"Bodoni Moda", Georgia, "Times New Roman", "Songti SC", "Noto Serif SC", serif';
/** Every face index.html declares, as document.fonts.load wants them: main.ts waits for these before Phaser measures text. */
export const FONT_FACES = ['16px "Source Serif 4"', 'italic 16px "Source Serif 4"', '600 16px "Source Serif 4"', '16px "Bodoni Moda"', 'italic 16px "Bodoni Moda"'];
/** Captions: an italic serif. Spread into a Phaser text style. */
export const CAPTION_FONT = { fontFamily: SERIF, fontStyle: 'italic' };

/** Whether the browser asks for less motion: no breathing glow, no fly-to-menu, plain fades. */
export const reducedMotion = (): boolean => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;


/** Notebook smell chips: one colour per smell in content, each dark enough for cream text. */
export const SMELLS: Record<string, string> = {
  coffee: '#6f4e37',
  'bay rum': '#a33b3b',
  'boot polish': '#3a3a3a',
  hay: '#7f6c12',
  earth: '#5a6b2f',
  cows: '#2f7a55',
  'sleepy smell': '#6a4f9c',
  bitter: '#2f6f80',
  'spirit gum': '#a34d70',
  'motor-car petrol': '#3d5a99',
  'carbolic soap': '#a35f1a',
};
