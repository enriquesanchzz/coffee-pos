import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        border: "hsl(var(--border))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: "hsl(var(--card) / <alpha-value>)",
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground) / <alpha-value>)",
        },
        // Módulo activo en la barra (lib/theme.ts).
        nav: {
          active: "hsl(var(--nav-active))",
          "active-foreground": "hsl(var(--nav-active-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
          solid: "hsl(var(--destructive-solid) / <alpha-value>)",
        },
        success: {
          DEFAULT: "hsl(var(--success) / <alpha-value>)",
          foreground: "hsl(var(--success-foreground) / <alpha-value>)",
          muted: "hsl(var(--success-muted) / <alpha-value>)",
        },
        warning: {
          DEFAULT: "hsl(var(--warning) / <alpha-value>)",
          foreground: "hsl(var(--warning-foreground) / <alpha-value>)",
          muted: "hsl(var(--warning-muted) / <alpha-value>)",
        },
        // Tienda en línea (app/globals.css --pdp-*): sin modificador de
        // opacidad, son hex.
        pdp: {
          ink: "var(--pdp-ink)",
          bg: "var(--pdp-bg)",
          cream: "var(--pdp-cream)",
          honey: "var(--pdp-honey)",
          "honey-dark": "var(--pdp-honey-dark)",
          caramel: "var(--pdp-caramel)",
          "caramel-dark": "var(--pdp-caramel-dark)",
          "caramel-deep": "var(--pdp-caramel-deep)",
          surface: "var(--pdp-surface)",
          "text-2": "var(--pdp-text-2)",
          error: "var(--pdp-error)",
          ok: "var(--pdp-ok)",
          border: "var(--pdp-border)",
          "border-input": "var(--pdp-border-input)",
          "tint-1": "var(--pdp-tint-1)",
          "tint-2": "var(--pdp-tint-2)",
          "tint-3": "var(--pdp-tint-3)",
          "tint-4": "var(--pdp-tint-4)",
          "tint-5": "var(--pdp-tint-5)",
        },
      },
      borderRadius: {
        "pdp-card": "var(--pdp-r-card)",
        "pdp-panel": "var(--pdp-r-panel)",
        "pdp-btn": "var(--pdp-r-btn)",
        "pdp-input": "var(--pdp-r-input)",
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [],
};

export default config;
