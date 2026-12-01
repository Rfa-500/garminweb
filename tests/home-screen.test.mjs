import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {basename} from 'node:path';

const file = name => readFile(new URL('../dist/' + name, import.meta.url));
const html = (await file('index.html')).toString();
const head = html.slice(0, html.indexOf('</head>'));
const manifest = JSON.parse(await file('manifest.webmanifest'));

async function checkPng(src, size) {
  const location = new URL(src);
  // The install agent may download artwork without the session cookie.
  assert.equal(location.protocol, 'https:');
  assert.notEqual(location.hostname, 'garminweb.vercel.app');
  const png = await file(basename(location.pathname));
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), size);
  assert.equal(png.readUInt32BE(20), size);
  assert.equal(png[25], 2, 'full-bleed opaque RGB');
}

test('Safari has an explicit large PNG and a credentialed manifest for the private dashboard', async () => {
  const touch = head.match(/<link\b[^>]*rel="apple-touch-icon"[^>]*>/)?.[0] || '';
  assert.match(touch, /sizes="180x180"/);
  await checkPng(touch.match(/href="([^"]+)"/)[1], 180);
  const link = head.match(/<link\b[^>]*rel="manifest"[^>]*>/)?.[0] || '';
  assert.match(link, /href="\/manifest.webmanifest"/);
  assert.match(link, /crossorigin="use-credentials"/);
  assert.ok(head.includes('name="apple-mobile-web-app-title" content="' + manifest.short_name + '"'));
  assert.ok(head.includes('name="theme-color" content="' + manifest.theme_color + '"'));
});

test('standalone installation opens the dashboard and includes both standard and maskable artwork', async () => {
  assert.equal(manifest.display, 'standalone');
  for (const key of ['id','start_url','scope']) assert.equal(manifest[key], '/');
  for (const size of [192,512]) {
    const icon = manifest.icons.find(i => i.type === 'image/png' && i.sizes === size + 'x' + size && i.purpose.split(' ').includes('any'));
    assert.ok(icon);
    await checkPng(icon.src, size);
  }
  assert.ok(manifest.icons.some(i => i.purpose.split(' ').includes('maskable')));
});
