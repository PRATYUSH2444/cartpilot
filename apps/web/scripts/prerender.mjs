import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const distDir = path.join(webRoot, 'dist');
const ssrDir = path.join(webRoot, 'dist-ssr');

function injectRouteIntoTemplate(template, appHtml, meta) {
  let html = template.replace('<!--app-html-->', appHtml);
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${meta.title}</title>`);
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
    `<meta name="description" content="${meta.description}" />`
  );
  html = html.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/,
    `<link rel="canonical" href="${meta.canonical}" />`
  );
  if (meta.jsonLdScripts) {
    html = html.replace('</head>', `    ${meta.jsonLdScripts}\n  </head>`);
  }
  return html;
}

async function run() {
  await build({
    root: webRoot,
    configFile: false,
    plugins: [react()],
    logLevel: 'silent',
    build: {
      ssr: 'src/entry-prerender.tsx',
      outDir: 'dist-ssr',
      emptyOutDir: true,
    },
  });

  const template = await fs.readFile(path.join(distDir, 'index.html'), 'utf-8');
  const ssrEntryPath = pathToFileURL(path.join(ssrDir, 'entry-prerender.js')).href;
  const { renderPublicRoute, getPublicRouteHeadMeta } = await import(ssrEntryPath);

  const routes = ['/', '/privacy', '/terms', '/refunds', '/shipping'];
  for (const url of routes) {
    const appHtml = renderPublicRoute(url);
    const meta = getPublicRouteHeadMeta(url);
    const outHtml = injectRouteIntoTemplate(template, appHtml, meta);

    if (url === '/') {
      await fs.writeFile(path.join(distDir, 'index.html'), outHtml, 'utf-8');
    } else {
      const slug = url.replace('/', '');
      const routeDir = path.join(distDir, slug);
      await fs.mkdir(routeDir, { recursive: true });
      await fs.writeFile(path.join(routeDir, 'index.html'), outHtml, 'utf-8');
    }
  }

  await fs.rm(ssrDir, { recursive: true, force: true });
  console.log(`Prerendered ${routes.length} public static HTML routes into dist/`);
}

run().catch((err) => {
  console.error('Prerender failed:', err);
  process.exit(1);
});
