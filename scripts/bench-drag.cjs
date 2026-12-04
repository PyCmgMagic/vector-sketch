const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { clickEditorAction } = require('./browser/helpers.cjs');
const bins = (process.env.PATH || '').split(path.delimiter).filter(dir => path.basename(dir) === '.bin');
const { chromium } = require(require.resolve(process.env.PLAYWRIGHT_MODULE || 'playwright', { paths: [__dirname, ...bins] }));
const url = process.argv[2] || 'http://localhost:4173';

function tiledScene(doc, copies) {
  const elements = [];
  for (let n = 0; n < copies; n++) {
    const dx = (n % 4) * 1160;
    const dy = Math.floor(n / 4) * 490;
    for (const original of doc.elements) {
      const el = structuredClone(original);
      el.id = n + '-' + original.id;
      el.groupId = null;
      el.x += dx;
      el.y += dy;
      for (const point of [el.startPoint, el.endPoint].filter(Boolean)) { point.x += dx; point.y += dy; }
      for (const anchor of [el.startBinding, el.endBinding].filter(Boolean)) anchor.elementId = n + '-' + anchor.elementId;
      elements.push(el);
    }
  }
  return { ...doc, elements, groups: {}, canvas: { ...doc.canvas, snapEnabled: false } };
}

async function measure(page, scene) {
  await page.getByLabel('打开绘图文档').setInputFiles({
    name: 'benchmark.vdraft.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(scene)),
  });
  const target = page.locator('[data-element-id="0-cloud-catalog"] > rect').first();
  await target.waitFor();
  const box = await target.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await target.evaluate(node => {
    const svg = node.closest('svg');
    let start = 0;
    const samples = [];
    const begin = event => { if (event.buttons === 1) start = performance.now(); };
    svg.addEventListener('pointermove', begin, true);
    const observer = new MutationObserver(() => {
      if (!start) return;
      node.getBoundingClientRect(); // Include layout through the first visible coordinate change.
      samples.push(performance.now() - start);
      start = 0;
    });
    observer.observe(node, { attributes: true, attributeFilter: ['x', 'y'] });
    window.finishDragBenchmark = () => {
      observer.disconnect();
      svg.removeEventListener('pointermove', begin, true);
      return samples;
    };
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= 80; step++) {
    const offset = step % 20;
    await page.mouse.move(x + (offset <= 10 ? offset : 20 - offset) * 2, y + (step % 2) * 2);
  }
  await page.mouse.up();
  const times = await page.evaluate(() => window.finishDragBenchmark());
  assert(times.length >= 65, '拖动样本不足：' + times.length);
  const sorted = times.slice(8).sort((a, b) => a - b);
  const percentile = fraction => Number(sorted[Math.ceil(sorted.length * fraction) - 1].toFixed(2));
  return { elements: scene.elements.length, samples: sorted.length, medianMs: percentile(0.5), p90Ms: percentile(0.9) };
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    await page.goto(url);
    const button = name => page.getByRole('button', { name, exact: true });
    await clickEditorAction(page, '模板库');
    await button('一键载入云原生微服务架构图').click();
    const [download] = await Promise.all([page.waitForEvent('download'), clickEditorAction(page, '保存文件')]);
    const doc = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
    for (const copies of [2, 32]) {
      const scene = tiledScene(doc, copies);
      console.log(JSON.stringify({ browser: browser.version(), ...await measure(page, scene) }));
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
