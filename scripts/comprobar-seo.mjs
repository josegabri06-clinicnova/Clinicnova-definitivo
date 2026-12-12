// Con el servidor de producción en marcha: node scripts/comprobar-seo.mjs http://127.0.0.1:3275
import assert from 'node:assert/strict';

const domain = 'https://clinic-nova.com';
const base = process.argv[2] || 'http://127.0.0.1:3000';
const failures = [];
async function check(path, status, verify = () => {}, bot = true) {
  try {
    const res = await fetch(new URL(path, base), {
      redirect: 'manual', signal: AbortSignal.timeout(20000),
      headers: { 'User-Agent': bot ? 'Googlebot' : 'Mozilla/5.0' },
    });
    const text = await res.text();
    assert.equal(res.status, status);
    verify(text, res.headers);
    console.log(status, path, res.headers.get('location') ?? '');
  } catch (error) {
    failures.push(path);
    console.error('Fallo', path, error.message.slice(0, 180));
  }
}

const urls = new Set();
const titles = new Set();
const descriptions = new Set();
await check('/sitemap.xml', 200, xml => {
  for (const [, url] of xml.matchAll(/<loc>(.*?)<\/loc>/g)) {
    assert.equal(new URL(url).origin, domain);
    assert.ok(!urls.has(url));
    urls.add(url);
  }
  assert.equal(urls.size, 23);
});
await check('/robots.txt', 200, body => {
  assert.ok(body.includes('Sitemap: ' + domain + '/sitemap.xml'));
  assert.ok(!body.includes('Disallow: /_next'));
});
for (const url of urls) {
  const { pathname } = new URL(url);
  await check(pathname, 200, (body, headers) => {
    const html = body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
    const canonical = [...html.matchAll(/rel="canonical" href="([^"]+)"/g)];
    assert.equal(canonical.length, 1, 'Debe haber una sola URL canónica');
    assert.equal(new URL(canonical[0][1]).href, url);
    assert.equal((html.match(/<h1\b/g) ?? []).length, 1, 'Falta el título visible o está duplicado');
    assert.ok(!/noindex/i.test(html + headers.get('x-robots-tag')));
    assert.ok(!/14 días gratis|search_term_string|software-gestion-clinica-dental-madrid/.test(html));
    const title = html.match(/<title>(.+?)<\/title>/)?.[1];
    const desc = html.match(/name="description" content="(.+?)"/)?.[1];
    assert.ok(title && !titles.has(title), 'Título ausente o repetido');
    assert.ok(desc && !descriptions.has(desc), 'Descripción ausente o repetida');
    titles.add(title);
    descriptions.add(desc);
    if (pathname === '/blog/software-gestion-clinica-dental-comparativa') {
      assert.match(title, /software dental con IA/i);
      for (const fragment of ['Clinic Cloud', 'Dentalink', 'ClinicNova', 'Adelantar cita', 'Mantener cita',
        '52 visitas adicionales', 'id="contact"', 'href="#contact"', 'Solicitar demostración gratuita']) {
        assert.ok(html.includes(fragment), 'Falta en la guía dental ' + fragment);
      }
    }
    if (pathname === '/blog') {
      for (const item of urls) {
        const path = new URL(item).pathname;
        if (path.startsWith('/blog/')) assert.ok(html.includes('href="' + path + '"'), path);
      }
    }
    if (pathname.startsWith('/blog/')) assert.ok(body.includes('"@type":"BlogPosting"'));
  });
}
const redirects = new Map([
  ['/cookies', '/politica-de-cookies'], ['/privacidad', '/politica-de-privacidad'],
  ['/condiciones-de-contratacion', '/terminos-de-uso'],
]);
for (const city of 'madrid barcelona valencia sevilla malaga bilbao alicante zaragoza granada murcia valladolid'.split(' ')) {
  for (const [service, destination] of [['dental', 'dentales'], ['estetica', 'esteticas'], ['medica', 'medicas']]) {
    redirects.set('/software-gestion-clinica-' + service + '-' + city, '/clinicas-' + destination);
  }
  redirects.set('/blog-automatizacion-clinicas-' + city, '/blog');
}
for (const [from, to] of redirects) {
  await check(from + '?utm_source=test', 301, (_, headers) => {
    assert.ok(urls.has(domain + to));
    assert.equal(new URL(headers.get('location'), base).href, base + to + '?utm_source=test');
  });
}
await check('/blog?q=%7Bsearch_term_string%7D', 308, (_, headers) => {
  assert.equal(new URL(headers.get('location'), base).href, base + '/blog');
});
await check('/blog?q=agenda', 200);
for (const path of ['/Sillones/M50-Cerezo/468357', '/Pijamas/Pijama-Raimon/768490', '/Mantas/Anais-Mus1I/14832',
  '/Hamacas/Hamaca-color/621908', '/gmedia/img_8907-jpg', '/gmedia/img_3006-jpg',
  '/2019/06/14/расслабляющие-уходовые-процедуры-в-nova-clini', '/blog/desconocido', '/ruta-inexistente',
  '/blog/software-gestion-clinica-dental-comparativa/extra', '/software-gestion-clinica-dental-inventada']) {
  await check(path, 404);
}
await check('/ruta-inexistente', 404, undefined, false);
for (const path of ['/admin/login', '/admin/citas', '/doctor', '/presupuesto/ejemplo', '/citas/portal', '/citas/calendario']) {
  await check(path, 200, (html, headers) => {
    assert.match(headers.get('x-robots-tag') ?? '', /noindex/);
    assert.ok(!html.includes('rel="canonical"'));
  });
}
assert.deepEqual(failures, []);
console.log('Verificadas', urls.size, 'páginas,', redirects.size, 'redirecciones, búsqueda antigua, errores 404 y rutas privadas.');
