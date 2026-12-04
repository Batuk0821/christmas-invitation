import localFont from 'next/font/local';

/*
 * The door entrance's typefaces, self-hosted (Noto Serif Display / Noto Sans
 * subsets with Cyrillic, SIL OFL 1.1, see FONT-LICENSE.txt). Exposed as CSS
 * variables and used by components/DoorEntrance.module.css.
 */
export const editorialFont = localFont({
  src: [
    { path: './editorial.woff', weight: '400', style: 'normal' },
    { path: './editorial-italic.woff', weight: '400', style: 'italic' },
  ],
  variable: '--font-editorial',
  display: 'swap',
  fallback: ['Georgia', 'serif'],
  adjustFontFallback: 'Times New Roman',
});

export const interfaceFont = localFont({
  src: './interface.woff',
  weight: '400',
  style: 'normal',
  variable: '--font-interface',
  display: 'swap',
  fallback: ['Arial', 'sans-serif'],
});

// A small Manrope subset with tabular digits. See MANROPE-OFL.txt.
export const countdownFont = localFont({
  src: './countdown-manrope.woff',
  weight: '600',
  style: 'normal',
  variable: '--font-countdown',
  display: 'swap',
  adjustFontFallback: false,
});
