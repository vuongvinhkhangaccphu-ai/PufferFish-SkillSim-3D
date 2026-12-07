/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        slatebg: {
          DEFAULT: "var(--bg-base)",
          elevated: "var(--bg-elevated)",
          panel: "var(--bg-panel)",
          hover: "var(--bg-hover)",
          input: "var(--bg-input)",
        },
        studio: {
          border: "var(--border-subtle)",
          "border-strong": "var(--border-strong)",
          text: "var(--text-primary)",
          muted: "var(--text-muted)",
          subtle: "var(--text-subtle)",
          accent: "var(--accent)",
          "accent-hover": "var(--accent-hover)",
          "accent-soft": "var(--accent-soft)",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "Segoe UI",
          "-apple-system",
          "BlinkMacSystemFont",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "Cascadia Code",
          "Consolas",
          "ui-monospace",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};
