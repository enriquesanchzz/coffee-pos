import localFont from "next/font/local";

// Fuentes reales guardadas en el repo (assets/fonts, subconjunto latino con
// acentos y ñ) para que "Redondeada"/"Serif" se vean realmente distintas sin
// depender de fuentes instaladas en el SO del dispositivo — los stacks de
// sistema (ui-rounded, etc.) solo funcionan en Apple/WebKit y en todo lo demás
// caen de vuelta al sans-serif por defecto.
//
// No usar next/font/google: descarga las fuentes en cada build y Next 15 falla
// ("Cannot read properties of null (reading '1')") cuando Google entrega
// enlaces sin extensión. Ver assets/fonts/README.md.
export const fontSans = localFont({
  src: "../assets/fonts/inter-latin-variable.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-sans",
  display: "swap",
});

export const fontRounded = localFont({
  src: [
    { path: "../assets/fonts/poppins-latin-400.woff2", weight: "400", style: "normal" },
    { path: "../assets/fonts/poppins-latin-500.woff2", weight: "500", style: "normal" },
    { path: "../assets/fonts/poppins-latin-600.woff2", weight: "600", style: "normal" },
    { path: "../assets/fonts/poppins-latin-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-rounded",
  display: "swap",
});

export const fontSerif = localFont({
  src: "../assets/fonts/lora-latin-variable.woff2",
  weight: "400 700",
  style: "normal",
  variable: "--font-serif",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

// Tienda en línea y registro de Pata de Perro: solo se aplica en su marco
// (components/publico/store-shell.tsx); en el sistema es una opción más de
// Apariencia (lib/theme.ts). Un solo archivo variable cubre 400 a 700.
export const fontJost = localFont({
  src: "../assets/fonts/jost-latin-variable.woff2",
  weight: "400 700",
  style: "normal",
  variable: "--font-jost",
  display: "swap",
});

export const FONT_VARIABLE_CLASSES = `${fontSans.variable} ${fontRounded.variable} ${fontSerif.variable} ${fontJost.variable}`;
