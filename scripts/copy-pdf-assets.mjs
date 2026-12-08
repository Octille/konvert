// pdf.js fetches fonts and image decoders as it needs them, so they have to be served as files
import { cpSync } from "node:fs";

for (const folder of ["cmaps", "iccs", "standard_fonts", "wasm"])
  cpSync(`node_modules/pdfjs-dist/${folder}`, `public/pdfjs/${folder}`, { recursive: true });
