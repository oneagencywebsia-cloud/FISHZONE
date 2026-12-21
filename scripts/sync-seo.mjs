#!/usr/bin/env node
/**
 * FishZone — sincronización SEO/AEO antes de cada deploy.
 *
 *   node scripts/sync-seo.mjs           regenera sitemap.xml y llms.txt y valida todo
 *   node scripts/sync-seo.mjs --check   no escribe nada; sale con error si algo está desfasado
 *
 * Sin dependencias externas. Hace cuatro cosas:
 *   1. sitemap.xml: una entrada por página indexable (raíz y blog/), <loc> = canonical,
 *      <lastmod> = la más reciente entre dateModified del JSON-LD y la fecha que ya tenía
 *      (nunca retrocede; si es nueva y no hay ninguna, la de hoy). Conserva el bloque <image:image>
 *      de la portada, el orden y changefreq/priority de lo que ya existe. Una entrada cuya página
 *      no existe es un ERROR (no se borra en silencio); las de páginas que existen pero ya no son
 *      indexables (noindex, aviso legal...) sí se quitan.
 *   2. llms.txt: cada línea "- [Título](url): descripción" se refresca con el <title> y la
 *      <meta description> reales de la página; añade las URLs indexables que falten (la portada se
 *      considera presente por el encabezado del archivo) y da error si enlaza una URL no indexable.
 *      El bloque manual de datos clave y las secciones no se tocan.
 *   3. Dockerfile: error si algún .html/.css/.js/fuente del proyecto no tiene su COPY, o si una
 *      página/hoja de estilo referencia un recurso local sin COPY (el Dockerfile copia archivo a
 *      archivo, no usa "COPY . ."), o si un COPY apunta a algo que no existe.
 *   4. JSON-LD: JSON.parse de todos los bloques application/ld+json (en cualquier orden de
 *      atributos) y comprobación de que cada referencia {"@id": ...} apunta a un nodo definido en
 *      el mismo @graph.
 *
 * Si hay algún error NO se escribe ningún archivo. Se auditan el HTML de la raíz y de blog/;
 * server/*.html solo se valida (JSON-LD). Quedan fuera de la lista de indexables: 404, aviso-legal,
 * privacidad, cookies y cualquier página con noindex.
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'Uso: node scripts/sync-seo.mjs [--check]\n  (sin opciones)  regenera sitemap.xml y llms.txt y valida todo\n  --check         no escribe nada; sale con error si algo está desfasado';
const ARGS = process.argv.slice(2);
const BAD = ARGS.filter((a) => !['--check', '--help', '-h'].includes(a));
if (BAD.length) { console.error(`Opción desconocida: ${BAD.join(' ')}\n${USAGE}`); process.exit(2); }
if (ARGS.includes('--help') || ARGS.includes('-h')) { console.log(USAGE); process.exit(0); }
const CHECK = ARGS.includes('--check');

const SITE = 'https://fishzone.es';
const EXCLUDED = new Set(['404.html', 'aviso-legal.html', 'privacidad.html', 'cookies.html']);
const NODE_ROUTE = /^\/capturas(\/|$)/; // las sirve el servicio Node, no hay HTML local
const TODAY = new Date().toISOString().slice(0, 10);

const errors = [];
const warnings = [];
const notes = [];
const writes = []; // { rel, text }: se vuelcan al final y solo si no hay errores
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const eolOf = (t) => ((t.match(/\r\n/g) || []).length > (t.match(/(?<!\r)\n/g) || []).length ? '\r\n' : '\n');

function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

// ───────────────────────── lectura de HTML (sin depender del orden de atributos) ─────────────────────────
const TAG_BODY = '((?:[^>"\']|"[^"]*"|\'[^\']*\')*)'; // admite ">" dentro de un valor entre comillas
function attrsOf(s) {
  const a = {};
  for (const m of s.matchAll(/([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    const k = m[1].toLowerCase();
    if (!(k in a)) a[k] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return a;
}
const tagsOf = (html, name) => [...html.matchAll(new RegExp('<' + name + '\\b' + TAG_BODY + '>', 'gi'))].map((m) => attrsOf(m[1]));
const LD_BLOCK = new RegExp('<script\\b' + TAG_BODY + '>([\\s\\S]*?)</script>', 'gi');
function ldBlocks(html) {
  const out = [];
  for (const m of html.matchAll(LD_BLOCK)) if ((attrsOf(m[1]).type || '').toLowerCase() === 'application/ld+json') out.push(m[2]);
  return out;
}
// Cuenta las menciones de "ld+json" y los bloques reconocidos: si no coinciden, algún bloque está mal escrito
// y ningún validador lo vería.
function ldMismatch(html) {
  const raw = (html.match(/ld\+json/gi) || []).length;
  const found = ldBlocks(html).length;
  return raw === found ? null : `hay ${raw} menciones de "ld+json" pero solo ${found} bloques <script type="application/ld+json"> reconocidos (atributo mal escrito o etiqueta sin cerrar)`;
}

// ───────────────────────── páginas ─────────────────────────
const htmlFiles = [
  ...readdirSync(ROOT).filter((f) => f.endsWith('.html')),
  ...(existsSync(join(ROOT, 'blog')) ? readdirSync(join(ROOT, 'blog')).filter((f) => f.endsWith('.html')).map((f) => 'blog/' + f) : []),
].sort();

// HTML en otras carpetas del proyecto: no se audita, pero conviene que alguien lo sepa
{
  const SKIP = new Set(['node_modules', 'blog', 'server', 'scripts', 'fonts', 'img', 'data']);
  const walk = (dir, rel) => {
    for (const f of readdirSync(dir)) {
      if (f.startsWith('.') || SKIP.has(f)) continue;
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p, rel + f + '/');
      else if (f.endsWith('.html') && rel) warn(`${rel}${f}: HTML fuera de la raíz y de blog/; el script no lo incluye en el sitemap ni en llms.txt`);
    }
  };
  walk(ROOT, '');
}

function parsePage(rel) {
  const raw = read(rel);
  const html = raw.replace(/<!--[\s\S]*?-->/g, '');
  const head = (html.match(/<head\b[\s\S]*?<\/head>/i) || [html])[0];
  const title = (() => { const m = head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i); return m ? decode(m[1].trim()) : null; })();
  const metas = tagsOf(head, 'meta');
  const metaAll = (name) => metas.filter((a) => (a.name || '').toLowerCase() === name && a.content != null).map((a) => decode(a.content.trim()));
  const desc = metaAll('description')[0] ?? null;
  // si hay varias etiquetas robots/googlebot gana la más restrictiva, así que se leen todas
  const robots = [...metaAll('robots'), ...metaAll('googlebot')].join(',').toLowerCase();
  const link = tagsOf(head, 'link').find((a) => (a.rel || '').toLowerCase().split(/\s+/).includes('canonical'));
  const canonical = link && link.href ? decode(link.href.trim()) : null;
  const ld = ldBlocks(html);
  let dateModified = null;
  for (const body of ld) {
    try {
      const j = JSON.parse(body);
      for (const n of j['@graph'] || [j]) {
        if (n && ['Article', 'BlogPosting', 'Blog'].includes(n['@type']) && n.dateModified) dateModified = String(n.dateModified).slice(0, 10);
      }
    } catch { /* lo informa el validador de JSON-LD */ }
  }
  return { rel, html: raw, ld, title, desc, noindex: /\b(noindex|none)\b/.test(robots), canonical, dateModified };
}

const pages = htmlFiles.map(parsePage);
const indexable = pages.filter((p) => !EXCLUDED.has(p.rel) && !p.noindex);
for (const p of indexable) {
  if (!p.canonical) err(`${p.rel}: falta <link rel="canonical">`);
  else if (!p.canonical.startsWith(SITE + '/')) err(`${p.rel}: canonical fuera de ${SITE}: ${p.canonical}`);
  else {
    const expected = SITE + (p.rel === 'index.html' ? '/' : p.rel === 'blog/index.html' ? '/blog/' : '/' + p.rel);
    if (p.canonical !== expected) err(`${p.rel}: el canonical (${p.canonical}) no coincide con la URL de la página (${expected})`);
  }
  if (!p.title) err(`${p.rel}: falta <title>`);
  if (!p.desc) warn(`${p.rel}: falta <meta name="description">`);
}
const byUrl = new Map(indexable.filter((p) => p.canonical).map((p) => [p.canonical, p]));
const everyCanonical = new Set(pages.map((p) => p.canonical).filter(Boolean));

// ───────────────────────── 1. sitemap.xml ─────────────────────────
function syncSitemap() {
  const rel = 'sitemap.xml';
  const xml = read(rel);
  const eol = eolOf(xml);
  const blocks = [...xml.matchAll(/[ \t]*<url>[\s\S]*?<\/url>/g)];
  if (!blocks.length) { err('sitemap.xml: no se han encontrado entradas <url>'); return; }
  const head = xml.slice(0, blocks[0].index);
  const tail = xml.slice(blocks[blocks.length - 1].index + blocks[blocks.length - 1][0].length);
  const seen = new Set();
  const out = [];
  const removed = [], moved = [], added = [];
  for (const b of blocks) {
    const loc = (b[0].match(/<loc>([^<]+)<\/loc>/) || [])[1];
    if (!loc) { err('sitemap.xml: hay un <url> sin <loc>'); continue; }
    const page = byUrl.get(loc);
    if (!page) {
      if (everyCanonical.has(loc)) { removed.push(loc); continue; } // la página existe pero ya no es indexable
      if (NODE_ROUTE.test(loc.replace(SITE, ''))) { out.push(b[0]); seen.add(loc); continue; } // la sirve el servicio Node
      err(`sitemap.xml: ${loc} no corresponde a ninguna página del proyecto (¿se renombró o se borró?); corrígelo a mano`);
      continue;
    }
    seen.add(loc);
    let block = b[0];
    const old = (block.match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1];
    // Nunca retrocede: si la página se tocó después de su dateModified, manda la fecha más reciente.
    const want = [page.dateModified, old].filter(Boolean).sort().pop() || TODAY;
    if (old !== want) { block = block.replace(/<lastmod>[^<]*<\/lastmod>/, `<lastmod>${want}</lastmod>`); moved.push(`${loc.replace(SITE, '')}: ${old || '—'} → ${want}`); }
    out.push(block);
  }
  for (const p of indexable) {
    if (!p.canonical || seen.has(p.canonical)) continue;
    const isHub = p.rel === 'blog/index.html';
    out.push(
      ['  <url>', `    <loc>${p.canonical}</loc>`, `    <lastmod>${p.dateModified || TODAY}</lastmod>`,
        `    <changefreq>${isHub ? 'weekly' : 'monthly'}</changefreq>`, `    <priority>${isHub ? '0.7' : '0.6'}</priority>`, '  </url>'].join(eol),
    );
    added.push(p.canonical.replace(SITE, '') || '/');
  }
  const next = (head + out.join(eol + eol) + tail).replace(/\r?\n/g, eol); // saltos de línea uniformes
  if (!/<urlset[\s\S]*<\/urlset>\s*$/.test(next) || (next.match(/<url>/g) || []).length !== (next.match(/<\/url>/g) || []).length) err('sitemap.xml: XML mal formado tras regenerar');
  const locs = [...next.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  if (new Set(locs).size !== locs.length) err('sitemap.xml: hay <loc> duplicados');
  notes.push(`sitemap.xml: ${locs.length} URLs · ${moved.length} lastmod cambiados · ${added.length} añadidas · ${removed.length} quitadas`);
  moved.forEach((m) => notes.push('   lastmod  ' + m));
  added.forEach((a) => notes.push('   añadida  ' + a));
  removed.forEach((r) => notes.push('   quitada  ' + r.replace(SITE, '')));
  if (next !== xml) { if (CHECK) err('sitemap.xml está desfasado (ejecuta node scripts/sync-seo.mjs)'); else writes.push({ rel, text: next }); }
}

// ───────────────────────── 2. llms.txt ─────────────────────────
function syncLlms() {
  const rel = 'llms.txt';
  const txt = read(rel);
  const eol = eolOf(txt);
  const lines = txt.split(/\r?\n/);
  const LINE = /^- \[([^\]]+)\]\((https:\/\/fishzone\.es\/[^)\s#]*)\)(?:: (.+))?$/;
  const changed = [];
  const covered = new Set();
  const next = lines.map((ln) => {
    const m = ln.match(LINE);
    if (!m) return ln;
    const [, , url, d] = m;
    covered.add(url);
    const page = byUrl.get(url);
    if (!page) { if (/\.html$|\/blog\/$/.test(url)) err(`llms.txt: enlaza ${url}, que no es una página indexable del sitio (no existe, es noindex o está excluida); quita o corrige esa línea`); return ln; }
    if (d === undefined || !page.desc) return ln; // las líneas sin descripción (Opcional) se dejan como están
    const t = page.title.replace(/\s*\|\s*FishZone$/, '');
    const fresh = `- [${t}](${url}): ${page.desc}`;
    if (fresh !== ln) changed.push(url.replace(SITE, ''));
    return fresh;
  });
  // sin líneas en blanco sueltas entre elementos de una lista
  const clean = next.filter((ln, i) => !(ln === '' && /^- /.test(next[i - 1] || '') && /^- /.test(next[i + 1] || '')));
  const blanks = next.length - clean.length;
  // URLs indexables que faltan: solo cuenta un enlace "[..](url)" exacto (la portada se da por presente por el encabezado)
  const missing = indexable.filter((p) => p.canonical && p.canonical !== SITE + '/' && !covered.has(p.canonical));
  let out = clean;
  if (missing.length) {
    const items = missing.map((p) => `- [${p.title.replace(/\s*\|\s*FishZone$/, '')}](${p.canonical})${p.desc ? ': ' + p.desc : ''}`);
    const hi = out.findIndex((l) => /^## Más guías\s*$/.test(l));
    if (hi !== -1) {
      // ya existe la sección: se añade al final de su lista, sin repetir el encabezado
      let end = out.findIndex((l, i) => i > hi && /^## /.test(l));
      if (end === -1) end = out.length;
      let last = end - 1;
      while (last > hi && !/^- /.test(out[last])) last--;
      out = [...out.slice(0, last + 1), ...items, ...out.slice(last + 1)];
    } else {
      const at = out.findIndex((l) => /^## Opcional/.test(l));
      const add = ['## Más guías', '', ...items, ''];
      out = at === -1 ? [...out, '', ...add] : [...out.slice(0, at), ...add, ...out.slice(at)];
    }
    missing.forEach((p) => notes.push('   llms.txt  añadida ' + p.canonical.replace(SITE, '')));
  }
  const res = out.join(eol).replace(/\r?\n/g, eol);
  notes.push(`llms.txt: ${changed.length} descripciones/títulos refrescados · ${missing.length} URLs añadidas · ${blanks} líneas en blanco sueltas quitadas`);
  changed.forEach((c) => notes.push('   refrescada ' + c));
  if (res !== txt) { if (CHECK) err('llms.txt está desfasado (ejecuta node scripts/sync-seo.mjs)'); else writes.push({ rel, text: res }); }
}

// ───────────────────────── 3. Dockerfile ─────────────────────────
function auditDockerfile() {
  const df = read('Dockerfile');
  const srcs = [];
  for (const ln of df.split(/\r?\n/)) {
    const m = ln.match(/^COPY\s+(?:--\S+\s+)*(.+?)\s+\S+\s*$/);
    if (m) srcs.push(...m[1].split(/\s+/));
  }
  const dirs = srcs.filter((s) => s.endsWith('/'));
  const covered = (f) => srcs.includes(f) || dirs.some((d) => f.startsWith(d));
  const need = [];
  for (const f of readdirSync(ROOT)) {
    if (statSync(join(ROOT, f)).isFile() && /\.(html|css|js)$/.test(f)) need.push(f);
  }
  if (existsSync(join(ROOT, 'fonts'))) for (const f of readdirSync(join(ROOT, 'fonts'))) if (/\.(woff2?|ttf|otf)$/.test(f)) need.push('fonts/' + f);
  if (existsSync(join(ROOT, 'blog'))) for (const f of readdirSync(join(ROOT, 'blog'))) if (f.endsWith('.html')) need.push('blog/' + f);
  const missing = need.filter((f) => !covered(f));
  missing.forEach((f) => err(`Dockerfile: falta COPY para ${f} (no se serviría en producción)`));
  // el reverso: COPY de algo que no existe rompería la construcción
  for (const s of srcs) if (!existsSync(join(ROOT, s))) err(`Dockerfile: COPY de un archivo que no existe: ${s}`);
  notes.push(`Dockerfile: ${need.length} archivos estáticos comprobados · ${missing.length} sin COPY`);

  // Recursos locales que las páginas y hojas de estilo referencian (imágenes, fuentes, CSS, JS,
  // manifiesto...): sin COPY darían 404 en producción aunque existan en el repositorio.
  const EXT = /\.(webp|jpe?g|png|svg|ico|woff2?|css|js|json|txt|xml|webmanifest|html|mp4|webm)$/i;
  const NODE_PATHS = /^(u|api|admin|capturas)\//; // los sirve el servicio Node, no nginx
  const refFiles = [
    ...htmlFiles,
    ...['server/shell-head.html', 'server/shell-tail.html'].filter((f) => existsSync(join(ROOT, f))),
    ...readdirSync(ROOT).filter((f) => f.endsWith('.css')),
  ];
  const refs = new Map(); // ruta → primer archivo que la usa
  const addRef = (raw, from) => {
    if (!raw || /^(?:[a-z][a-z0-9+.-]*:|\/\/|\{|\$)/i.test(raw)) return;
    const clean = raw.split(/[?#]/)[0];
    if (!clean || !EXT.test(clean)) return;
    const base = from.includes('/') && !from.startsWith('server/') ? from.replace(/[^/]*$/, '') : '';
    const p = clean.startsWith('/') ? clean.slice(1) : base + clean;
    if (NODE_PATHS.test(p)) return;
    if (!refs.has(p)) refs.set(p, from);
  };
  for (const rel of refFiles) {
    const t = read(rel);
    for (const m of t.matchAll(/\b(?:src|href|poster)=["']([^"']+)["']/g)) addRef(m[1].trim(), rel);
    for (const m of t.matchAll(/\bsrcset=["']([^"']+)["']/g)) for (const part of m[1].split(',')) addRef(part.trim().split(/\s+/)[0], rel);
    for (const m of t.matchAll(/url\(\s*["']?([^"')\s]+)/g)) addRef(m[1], rel);
  }
  let bad = 0;
  for (const [p, from] of refs) {
    if (!existsSync(join(ROOT, p))) { err(`${from}: referencia a ${p}, que no existe en el repositorio`); bad++; }
    else if (!covered(p)) { err(`Dockerfile: ${p} (lo usa ${from}) no tiene COPY: daría 404 en producción`); bad++; }
  }
  notes.push(`Recursos referenciados: ${refs.size} comprobados · ${bad} con problema`);
}

// ───────────────────────── 4. JSON-LD ─────────────────────────
function validateJsonLd() {
  const serverHtml = existsSync(join(ROOT, 'server')) ? readdirSync(join(ROOT, 'server')).filter((f) => f.endsWith('.html')).map((f) => 'server/' + f) : [];
  const files = [...htmlFiles, ...serverHtml];
  let blocks = 0;
  for (const rel of files) {
    const page = pages.find((p) => p.rel === rel);
    const html = page ? page.html : read(rel);
    const mismatch = ldMismatch(html);
    if (mismatch) err(`${rel}: ${mismatch}`);
    for (const body of ldBlocks(html)) {
      blocks++;
      let j;
      try { j = JSON.parse(body); } catch (e) { err(`${rel}: JSON-LD inválido (${e.message})`); continue; }
      const graph = j['@graph'] || [j];
      const defined = new Set(graph.map((n) => n && n['@id']).filter(Boolean));
      const refs = [];
      (function walk(o) {
        if (Array.isArray(o)) return o.forEach(walk);
        if (o && typeof o === 'object') {
          const k = Object.keys(o);
          if (k.length === 1 && k[0] === '@id') refs.push(o['@id']); else k.forEach((x) => walk(o[x]));
        }
      })(graph);
      for (const r of refs) if (!defined.has(r)) err(`${rel}: referencia {"@id": "${r}"} sin nodo definido en su @graph`);
    }
  }
  notes.push(`JSON-LD: ${blocks} bloques en ${files.length} archivos`);
}

syncSitemap();
syncLlms();
auditDockerfile();
validateJsonLd();

console.log(CHECK ? 'sync-seo (modo --check, sin escribir)\n' : 'sync-seo\n');
notes.forEach((n) => console.log(n));
if (warnings.length) { console.log('\nAvisos:'); warnings.forEach((w) => console.log('  · ' + w)); }
if (errors.length) {
  console.log('\nERRORES:'); errors.forEach((e) => console.log('  ✗ ' + e));
  console.log(`\n${errors.length} error(es).${!CHECK && writes.length ? ' No se ha escrito ningún archivo.' : ''}`);
  process.exitCode = 1;
} else {
  if (!CHECK) {
    for (const w of writes) writeFileSync(join(ROOT, w.rel), w.text);
    console.log(writes.length ? `\nEscrito: ${writes.map((w) => w.rel).join(', ')}` : '\nSin cambios que escribir.');
  }
  console.log('\nTodo correcto.');
}
