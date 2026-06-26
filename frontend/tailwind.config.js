/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Notion-inspired neutral palette + one accent.
        ink: "#37352f",
        subtle: "#787774",
        faint: "#9b9a97",
        line: "#e9e9e7",
        paper: "#ffffff",
        sidebar: "#fbfbfa",
        hover: "#efefee",
        accent: "#2383e2",
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Helvetica",
          "Arial",
          "sans-serif",
        ],
        mono: ["SFMono-Regular", "Consolas", "Liberation Mono", "Menlo", "monospace"],
      },
    },
  },
  plugins: [],
};
