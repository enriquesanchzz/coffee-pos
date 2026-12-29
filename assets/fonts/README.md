# Tipografías

Las usa `lib/fonts.ts` con `next/font/local`. Están en el repo para que
`npm run build` no dependa de Google Fonts.

| Fuente | Archivos | Pesos | Versión en Google Fonts | Licencia |
|---|---|---|---|---|
| Inter | `inter-latin-variable.woff2` | 100–900 (variable) | v21 | `OFL-inter.txt` |
| Poppins | `poppins-latin-{400,500,600,700}.woff2` | 400, 500, 600, 700 | v24 | `OFL-poppins.txt` |
| Lora | `lora-latin-variable.woff2` | 400–700 (variable) | v37 | `OFL-lora.txt` |
| Jost | `jost-latin-variable.woff2` | 400–700 (variable) | v20 | `OFL-jost.txt` |

Son los archivos del subconjunto `latin` que sirve Google Fonts, sin
modificar. Incluye acentos, ñ, ü, ¿ ¡ y €. Un carácter fuera de ese
subconjunto (por ejemplo `ő` o cirílico) se ve con la fuente del sistema.
