# Halfline · web

Frontend de Halfline: React 19, TypeScript, Vite y Tailwind 4. Lee los datos de la API Python (`python -m futdata.api`, puerto 8000).

```bash
npm install
npm run dev     # http://localhost:5173
npm run build
```

El sistema visual está en `src/index.css` y la guía de diseño en `../docs/design/research.md`.

Con `VITE_STATIC=1` (y `BASE_PATH=/halfline/`) no llama a la API: lee los JSON que exporta `scripts/export_static.py`. Es el modo que publica `../scripts/deploy_pages.sh` en GitHub Pages.
