/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        bg: {
          primary: '#0B0D12',
          sidebar: '#11141C',
          card: '#171B25',
          elevated: '#1D2230',
        },
        accent: {
          primary: '#7C6CFF',
          primaryHover: '#6A58F5',
          secondary: '#37C9B5',
        },
        text: {
          primary: '#F5F5F7',
          secondary: '#969BAA',
          muted: '#686E80',
        },
        border: {
          subtle: 'rgba(255, 255, 255, 0.08)',
          strong: 'rgba(255, 255, 255, 0.14)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
