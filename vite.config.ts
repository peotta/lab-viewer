import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';

// Título e descrição do index.html vêm do config da disciplina (gerado em src/generated/labs.json).
const metaDoSite = () => ({
  name: 'meta-do-site',
  transformIndexHtml(html: string) {
    const { meta } = JSON.parse(fs.readFileSync('src/generated/labs.json', 'utf-8'));
    const nome = `${meta.codigo} - ${meta.nome}`;
    return html
      .replace(/<title>[^<]*<\/title>/, `<title>Laboratórios ${nome}</title>`)
      .replace(
        /(<meta name="description" content=")[^"]*"/,
        `$1Roteiros de laboratório ${nome} (UnB), com navegação por passos, índice lateral e acompanhamento de progresso."`,
      );
  },
});

// base './' permite publicar o site em qualquer subpasta (ex.: docs/labs/ no GitHub Pages).
// O roteamento usa HashRouter, portanto recarregar qualquer página funciona em hospedagem estática.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), metaDoSite()],
  build: { chunkSizeWarningLimit: 900, outDir: process.env.LAB_OUT || 'dist', emptyOutDir: true },
});
