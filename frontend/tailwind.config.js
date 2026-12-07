/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#FAF7F2',
        cardstock: '#F1ECE3',
        obsidian: '#141210',
        ink: '#161412',
        graphite: '#5F5A52',
        rule: '#E2DDD3',
        vermilion: '#C84B31',
        evidence: '#1E6B52',
        ochre: '#A6681B',
      },
      fontFamily: {
        serif: ['"Plus Jakarta Sans"', '"Inter"', 'system-ui', 'sans-serif'],
        wordmark: ['"Plus Jakarta Sans"', '"Inter"', 'system-ui', 'sans-serif'],
        sans: ['"Inter"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        soft: '0 8px 30px -12px rgba(20, 18, 16, 0.08)',
        elevated: '0 20px 50px -20px rgba(20, 18, 16, 0.16)',
      },
    },
  },
  plugins: [],
};
