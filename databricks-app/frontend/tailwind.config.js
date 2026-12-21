/** @type {import('tailwindcss').Config} */
// Quanta Services brand palette and type (quanta-branding-designer).
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        infrared: { dark: '#AA0011', DEFAULT: '#CD0A1B', light: '#EF1220' },
        bolt: { dark: '#D87C0A', DEFAULT: '#F0941C', light: '#FFAE4D' },
        carbon: {
          darkest: '#1A1717', DEFAULT: '#221F1F',
          1: '#3C3A3A', 2: '#575454', 3: '#716F6F', 4: '#8B8A8A',
          5: '#A5A4A4', 6: '#C0BFBF', 7: '#DAD9D9', 8: '#F4F4F4',
        },
      },
      fontFamily: {
        heading: ['"Alternate Gothic Extra Condensed ATF"', '"Arial Narrow"', 'Arial', 'sans-serif'],
        sans: ['"Proxima Nova"', '"Helvetica Neue"', 'Arial', 'sans-serif'],
      },
      letterSpacing: { brand: '0.04em', label: '0.15em' },
    },
  },
  plugins: [],
}
