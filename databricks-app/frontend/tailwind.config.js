/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: '#0b2545', 600: '#13315c', 50: '#eef3fa' },
      },
    },
  },
  plugins: [],
}
