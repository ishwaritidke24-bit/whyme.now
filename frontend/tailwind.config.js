/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#F7F4ED',
        cardstock: '#EFECE4',
        ink: '#181816',
        graphite: '#5C5A54',
        rule: '#D6D0C4',
        vermilion: '#B83A2D',
        evidence: '#265947',
        ochre: '#9E6316',
      },
      fontFamily: {
        serif: ['"Newsreader"', 'Georgia', 'serif'],
        sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
