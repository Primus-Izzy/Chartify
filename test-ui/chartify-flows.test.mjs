// Browser test of the Chartify sidebar, Gallery and Settings dialog with real chart libraries (Chart.js,
// d3, d3-sankey and wordcloud2, served from node_modules in place of the CDNs): every chart type is
// drawn from sample data, a chart is drawn from the user's own range (with dates and hostile text),
// customisations redraw it, the image is exported at the chosen size and format, charts are drawn
// into a sheet as cells, and the dialogs save settings and the brand palette.
// The generic ui.test.mjs only clicks buttons without the chart libraries.
//
// Requires Playwright with Chromium: npx playwright install chromium
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAddonRuntime } from '../tools/gas-mock/index.mjs';
import { loadPlaywright, bridgeScript } from '../tools/ui-harness.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
// node_modules lives in the repository's root (or next to the add-on once it is its own repository).
const MODULES = (() => {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  while (!fs.existsSync(path.join(dir, 'node_modules', 'chart.js')) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  return path.join(dir, 'node_modules');
})();
const pw = loadPlaywright();
const NY = 'America/New_York';
const midnightNY = (y, m, d) => new Date(Date.UTC(y, m - 1, d, 5));

const LIBRARIES = [
  [/chart\.js@[^/]+\/dist\/chart\.umd(\.min)?\.js/, 'chart.js/dist/chart.umd.js'],
  [/\/npm\/d3@7[^/]*\/dist\/d3\.min\.js/, 'd3/dist/d3.min.js'],
  [/d3-sankey@[^/]+\/dist\/d3-sankey\.min\.js/, 'd3-sankey/dist/d3-sankey.min.js'],
  [/wordcloud@[^/]+\/src\/wordcloud2\.js/, 'wordcloud/src/wordcloud2.js'],
];

function library(url) {
  for (const [pattern, file] of LIBRARIES) if (pattern.test(url)) return fs.readFileSync(path.join(MODULES, file), 'utf8');
  return null;
}

async function openUi(browser, rt, ui, { viewport = { width: 300, height: 1600 }, libraries = true } = {}) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  const requested = [];
  page.on('pageerror', e => errors.push(`page error: ${e.message}`));
  page.on('console', m => m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text()) && errors.push(`console.error: ${m.text()}`));
  page.on('dialog', d => {
    errors.push(`unexpected browser dialog: ${d.message()}`);
    d.dismiss();
  });
  await page.route('**/*', route => {
    const url = route.request().url();
    if (/^(data|blob|about):/.test(url)) return route.continue();
    requested.push(url);
    const lib = libraries ? library(url) : null;
    return lib ? route.fulfill({ status: 200, contentType: 'application/javascript', body: lib }) : route.abort();
  });
  let inflight = 0;
  await page.exposeBinding('__gasCall', async (_source, name, argsJson) => {
    inflight++;
    try {
      const value = rt.callFromClient(name, ...JSON.parse(argsJson));
      for (const p of rt.state.clientProblems.splice(0)) errors.push(`unsendable: ${p.problems.join('; ')}`);
      return JSON.stringify({ ok: true, value: value === undefined ? null : value });
    } catch (e) {
      if (/TypeError|ReferenceError|is not a function|is not defined/.test(`${e.name} ${e.message}`)) errors.push(`server bug: ${name}: ${e.message}`);
      return JSON.stringify({ ok: false, error: e.message });
    } finally {
      inflight--;
    }
  });
  const host = [];
  await page.exposeBinding('__gasHost', async (_source, action) => {
    host.push(action);
  });
  const names = rt.functionNames().filter(n => !n.endsWith('_'));
  await page.setContent(ui.html.replace(/<head[^>]*>/i, m => `${m}<script>${bridgeScript(names)}</script>`), { waitUntil: 'load' });
  const settle = async (ms = 350) => {
    await page.waitForTimeout(150);
    for (let i = 0; i < 100 && inflight > 0; i++) await page.waitForTimeout(50);
    await page.waitForTimeout(ms);
  };
  await settle();
  return { page, errors, requested, host, settle };
}

const sidebar = rt => {
  rt.call('openChartBuilder');
  return rt.lastUi();
};

const pngSize = base64 => {
  const bytes = Buffer.from(base64, 'base64');
  return { magic: bytes.subarray(1, 4).toString(), width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
};

const lastExport = rt => {
  const bytes = rt.eval(`(() => { const f = DriveApp.getFoldersByName('Chartify Exports').next().getFiles(); let last; while (f.hasNext()) last = f.next(); return Utilities.base64Encode(last.getBlob().getBytes()); })()`);
  return Buffer.from(bytes, 'base64');
};

const SALES = () => [
  ['Month', 'Revenue', 'Orders'],
  [midnightNY(2024, 1, 15), 1200, 40],
  [midnightNY(2024, 2, 15), 1500, 52],
  [midnightNY(2024, 3, 15), 900, 31],
];

test('the sidebar draws every chart type from sample data with the real libraries and fits 300 px', { skip: !pw && 'playwright is not installed', timeout: 240000 }, async () => {
  const rt = createAddonRuntime(SRC, { spreadsheet: { name: 'Sales', sheets: { Data: SALES() } }, timeZone: NY });
  const browser = await pw.chromium.launch();
  try {
    const { page, errors, settle } = await openUi(browser, rt, sidebar(rt));
    const alertText = () => page.textContent('.alert').catch(() => '');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= 300), true, 'no horizontal scrolling at 300 px');
    assert.equal(await page.isVisible('.alert.error'), false, 'opening with nothing selected shows no error');

    const outcomes = {};
    for (const type of ['sankey', 'sunburst', 'treemap', 'wordcloud', 'bubble', 'radar', 'waterfall', 'funnel']) {
      await page.click(`[data-type="${type}"]`);
      await page.click('text=Use Sample Data');
      await settle();
      assert.match(await alertText(), /Sample data loaded/);
      assert.match(await page.textContent('#rangeDisplay'), /Sample data \(not from your sheet\)/);
      await page.click('#generateBtn');
      await settle(600);
      outcomes[type] = await alertText();
      const shown = await page.evaluate(() => ({
        canvasBox: getComputedStyle(document.getElementById('canvasBox')).display,
        svgs: document.querySelectorAll('#d3Chart svg').length,
        cloudCanvas: document.querySelectorAll('#d3Chart canvas').length,
        exportEnabled: !document.getElementById('exportBtn').disabled,
        overflow: document.documentElement.scrollWidth > 300,
      }));
      assert.match(outcomes[type], /Chart generated successfully/, `${type}: ${outcomes[type]}`);
      assert.equal(shown.exportEnabled, true, `${type}: export enabled`);
      assert.equal(shown.overflow, false, `${type}: fits 300 px`);
      const canvasType = ['bubble', 'radar', 'waterfall', 'funnel'].includes(type);
      assert.equal(shown.canvasBox === 'block', canvasType, `${type}: canvas shown only for canvas charts`);
      assert.equal(shown.svgs, ['sankey', 'sunburst', 'treemap'].includes(type) ? 1 : 0, `${type}: svg count`);
      assert.equal(shown.cloudCanvas, type === 'wordcloud' ? 1 : 0, `${type}: word cloud canvas`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('the sidebar charts the user\'s own range: dates arrive as text, hostile text stays text, bad data is explained', { skip: !pw && 'playwright is not installed', timeout: 180000 }, async () => {
  const rows = [['Region <img src=x onerror=alert(1)>', 'Sales'], ['<b>North</b>', 40], ["<img src=x onerror=alert(2)>", 25], [midnightNY(2024, 1, 15), 10]];
  const rt = createAddonRuntime(SRC, { spreadsheet: { name: 'T', sheets: { Data: rows } }, timeZone: NY });
  rt.select('Data!A1:B4');
  const browser = await pw.chromium.launch();
  try {
    const { page, errors, settle } = await openUi(browser, rt, sidebar(rt));
    // Loaded on open from the current selection, dates included (they used to arrive as null and crash).
    assert.equal(await page.textContent('#rangeDisplay'), 'A1:B4');
    assert.equal(await page.textContent('#rowCount'), '3');
    assert.match(await page.textContent('#headersDisplay'), /<img src=x onerror=alert\(1\)>, Sales/);
    assert.equal(await page.locator('#dataInfo img').count(), 0, 'headers are shown as text');

    await page.click('[data-type="treemap"]');
    await page.click('#generateBtn');
    await settle(600);
    assert.match(await page.textContent('.alert'), /Chart generated successfully/);
    assert.match(await page.textContent('#d3Chart svg'), /<b>North<\/b>|2024-01-15/);
    assert.equal(await page.locator('#d3Chart img, #d3Chart b').count(), 0, 'labels in the chart are text, not markup');

    // The same data is wrong for a funnel only because of the date row's text value.
    await page.click('[data-type="funnel"]');
    assert.equal(await page.locator('#d3Chart svg').count(), 0, 'choosing another type removes the old chart');
    assert.equal(await page.isDisabled('#exportBtn'), true, 'so Export cannot send a stale chart');
    await page.fill('#rangeInput', 'Data!A1:A4');
    await page.click('text=Load');
    await settle();
    assert.match(await page.textContent('.alert'), /at least 2 rows and 2 columns/);

    // Text where numbers are needed is explained, not drawn as zeros.
    rt.setValues('Data', [['Stage', 'Count'], ['A', 5], ['B', 'many']]);
    await page.fill('#rangeInput', 'A1:B3');
    await page.click('text=Load');
    await settle();
    await page.click('#generateBtn');
    await settle();
    assert.match(await page.textContent('.alert'), /Row 3 of the selected range has "many" in column 2 \(Count\) where a number is needed/);
    assert.equal(await page.isDisabled('#exportBtn'), true);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('customisations redraw every chart type, the theme sets the background and the saved settings are applied on open', { skip: !pw && 'playwright is not installed', timeout: 180000 }, async () => {
  const rt = createAddonRuntime(SRC, { spreadsheet: { name: 'T', sheets: { Data: [['Stage', 'Count'], ['A', 5]] } }, timeZone: NY });
  rt.callFromClient('updateUserSettings', { theme: 'dark', animations: false, tooltips: false, exportFormat: 'jpeg', chartSize: 'small' });
  const browser = await pw.chromium.launch();
  try {
    const { page, errors, settle } = await openUi(browser, rt, sidebar(rt));
    assert.equal(await page.getAttribute('.theme-option.selected', 'data-theme'), 'dark');
    assert.equal(await page.isChecked('#enableAnimations'), false);
    assert.equal(await page.isChecked('#showTooltips'), false);
    assert.equal(await page.inputValue('#exportFormat'), 'jpeg');
    assert.equal(await page.inputValue('#imageSize'), 'small');

    await page.click('[data-type="treemap"]');
    await page.click('text=Use Sample Data');
    await settle();
    await page.click('#generateBtn');
    await settle(600);
    assert.equal(await page.getAttribute('#d3Chart svg rect', 'fill'), '#202124', 'dark theme paints a dark background');
    assert.equal(await page.locator('#d3Chart svg title').count(), 0, 'tooltips are off, so no hover text');

    await page.check('#showTooltips');
    await settle();
    assert.ok(await page.locator('#d3Chart svg title').count() > 0, 'turning tooltips on redraws with hover text');

    await page.click('[data-theme="classic"]');
    await settle();
    assert.equal(await page.getAttribute('#d3Chart svg rect', 'fill'), '#fffdf7');
    await page.fill('#chartTitle', 'Revenue by city');
    await page.waitForTimeout(600);
    assert.equal(await page.textContent('#d3Chart svg text'), 'Revenue by city');
    await page.uncheck('#showLabels');
    await settle();
    assert.equal(await page.locator('#d3Chart svg text').count(), 1, 'only the title text is left without labels');

    // A canvas chart picks the same options up: title text and the chosen palette colours.
    await page.click('[data-type="funnel"]');
    await settle();
    await page.click('#generateBtn');
    await settle(600);
    const funnel = await page.evaluate(() => ({
      title: currentChart.options.plugins.title.text,
      colors: currentChart.data.datasets[0].backgroundColor.slice(0, 2),
      animation: currentChart.options.animation.duration,
    }));
    assert.equal(funnel.title, 'Revenue by city');
    assert.equal(funnel.animation, 0);
    await page.click('[data-color="red"]');
    await settle();
    const recolored = await page.evaluate(() => currentChart.data.datasets[0].backgroundColor[0]);
    assert.notEqual(recolored, funnel.colors[0]);
    assert.match(recolored, /234, 67, 53/, 'the red palette is applied');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('exporting writes the chosen size and format to Drive, places the image in the sheet and the Gallery lists it', { skip: !pw && 'playwright is not installed', timeout: 240000 }, async () => {
  const rt = createAddonRuntime(SRC, { spreadsheet: { name: 'T', sheets: { Data: [['Stage', 'Count'], ['Visitors', 1000], ['Sign-ups', 400], ['Paid', 100]] } }, timeZone: NY });
  rt.select('Data!A1:B4');
  const browser = await pw.chromium.launch();
  try {
    const { page, errors, settle } = await openUi(browser, rt, sidebar(rt));
    assert.equal(await page.isDisabled('#exportBtn'), true, 'export waits for a chart');

    // A Chart.js chart at the default size (Medium, 800 x 600, PNG)
    await page.click('[data-type="funnel"]');
    await page.click('#generateBtn');
    await settle(600);
    await page.click('#exportBtn');
    await settle(600);
    assert.match(await page.textContent('.alert'), /Chart exported to the "Chartify Exports" folder in Google Drive and placed in the sheet beside your data/);
    let file = lastExport(rt);
    assert.deepEqual(pngSize(file.toString('base64')), { magic: 'PNG', width: 800, height: 600 });
    assert.equal(rt.state.images.length, 1);

    // An SVG chart at Small, as JPEG
    await page.click('[data-type="sankey"]');
    await page.click('text=Use Sample Data');
    await settle();
    await page.click('#generateBtn');
    await settle(600);
    await page.selectOption('#imageSize', 'small');
    await page.selectOption('#exportFormat', 'jpeg');
    await page.click('#exportBtn');
    await settle(800);
    file = lastExport(rt);
    assert.equal(file[0], 0xff, 'a JPEG starts with FFD8');
    assert.equal(file[1], 0xd8);

    // A word cloud at Large
    await page.click('[data-type="wordcloud"]');
    await settle();
    await page.click('#generateBtn');
    await settle(900);
    await page.selectOption('#imageSize', 'large');
    await page.selectOption('#exportFormat', 'png');
    await page.click('#exportBtn');
    await settle(800);
    assert.deepEqual(pngSize(lastExport(rt).toString('base64')), { magic: 'PNG', width: 1200, height: 900 });
    assert.equal(rt.callFromClient('getChartAnalytics').exportsCount, 3);
    assert.deepEqual(errors, []);
    await page.close();

    // The Gallery lists the three exports, newest first, with a link to each file.
    rt.call('openChartGallery');
    const gallery = await openUi(browser, rt, rt.lastUi(), { viewport: { width: 800, height: 600 } });
    assert.equal(await gallery.page.textContent('#exportsCount'), '3');
    assert.equal(await gallery.page.locator('.chart-item').count(), 3);
    assert.match(await gallery.page.textContent('.chart-item'), /wordcloud chart/);
    assert.match(await gallery.page.textContent('.chart-item'), /Exported: \d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    assert.match(await gallery.page.getAttribute('.chart-item a', 'href'), /^https:\/\/drive\.google\.com\//);
    await gallery.page.click('.chart-item [data-delete-id]');
    await gallery.settle();
    assert.equal(await gallery.page.locator('.chart-item').count(), 2);
    assert.match(await gallery.page.textContent('#alertContainer'), /Removed from the list. The image in Drive was not touched/);
    assert.deepEqual(gallery.errors, []);
  } finally {
    await browser.close();
  }
});

test('Sheet Charts draws into a sheet from the sidebar and reports problems in plain words', { skip: !pw && 'playwright is not installed', timeout: 180000 }, async () => {
  const rt = createAddonRuntime(SRC, { spreadsheet: { name: 'T', sheets: { Data: [['Stage', 'Count'], ['Visitors', 1000], ['Sign-ups', 400], ['Paid', 100]] } }, timeZone: NY });
  const browser = await pw.chromium.launch();
  try {
    const { page, errors, settle } = await openUi(browser, rt, sidebar(rt));
    assert.deepEqual(
      await page.$$eval('#cellChartType option', options => options.map(o => o.textContent)),
      ['Funnel', 'Bullet', 'Waffle (100 cells)', 'Box and whisker summary', 'Dumbbell (two points)']
    );
    assert.match(await page.textContent('#cellChartShape'), /Data shape:.*2 columns/);

    await page.fill('#cellSourceRange', 'Data!A1:B4');
    await page.fill('#cellChartTitle', 'My funnel');
    await page.click('#renderCellChartBtn');
    await settle();
    assert.match(await page.textContent('.alert'), /Funnel drawn on the sheet "Chartify Chart" from Data!A1:B4 as 8 by 44 coloured cells/);
    assert.equal(rt.values('Chartify Chart')[0][0], 'My funnel');

    await page.selectOption('#cellChartType', 'dumbbell');
    assert.match(await page.textContent('#cellChartShape'), /3 columns/);
    await page.click('#renderCellChartBtn');
    await settle();
    assert.match(await page.textContent('.alert.error'), /A dumbbell chart needs exactly 3 columns/);

    await page.selectOption('#cellChartType', 'funnel');
    await page.fill('#cellTargetSheet', 'Data');
    await page.click('#renderCellChartBtn');
    await settle();
    assert.match(await page.textContent('.alert.error'), /different sheet name/);

    // A custom number format is used for the labels
    await page.fill('#cellTargetSheet', 'Funnel two');
    await page.selectOption('#cellNumberFormat', 'custom');
    await page.fill('#cellNumberFormatCustom', '0.0');
    await page.click('#renderCellChartBtn');
    await settle();
    const format = rt.eval(`SpreadsheetApp.getActive().getSheetByName('Funnel two').getRange(4, 2).getNumberFormat()`);
    assert.equal(format, '0.0');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('a chart library that cannot be loaded gives a clear message instead of a blank chart', { skip: !pw && 'playwright is not installed', timeout: 120000 }, async () => {
  const rt = createAddonRuntime(SRC, { spreadsheet: { name: 'T', sheets: { Data: [['Stage', 'Count', 'Extra'], ['A', 5, 1], ['B', 3, 2]] } }, timeZone: NY });
  rt.select('Data!A1:C3');
  const browser = await pw.chromium.launch();
  try {
    const { page, settle } = await openUi(browser, rt, sidebar(rt), { libraries: false });
    for (const [type, library] of [['funnel', 'Chart.js'], ['sankey', 'd3'], ['wordcloud', 'word cloud']]) {
      await page.click(`[data-type="${type}"]`);
      await page.click('#generateBtn');
      await settle();
      assert.match(await page.textContent('.alert.error'), new RegExp(`The ${library} library could not be loaded`));
      assert.equal(await page.isDisabled('#exportBtn'), true);
    }
    // The drawing-into-a-sheet charts need no library at all.
    await page.fill('#cellSourceRange', 'A1:B3');
    await page.click('#renderCellChartBtn');
    await settle();
    assert.match(await page.textContent('.alert'), /Funnel drawn on the sheet/);
  } finally {
    await browser.close();
  }
});

test('the libraries are pinned, loaded only from jsDelivr and nothing else is requested', { skip: !pw && 'playwright is not installed', timeout: 120000 }, async () => {
  const rt = createAddonRuntime(SRC, { spreadsheet: { name: 'T', sheets: { Data: [['A', 'B'], [1, 2]] } }, timeZone: NY });
  const browser = await pw.chromium.launch();
  try {
    const { requested } = await openUi(browser, rt, sidebar(rt));
    assert.deepEqual([...new Set(requested)].sort(), [
      'https://cdn.jsdelivr.net/npm/chart.js@4.2.1/dist/chart.umd.js',
      'https://cdn.jsdelivr.net/npm/d3-sankey@0.12.3/dist/d3-sankey.min.js',
      'https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js',
      'https://cdn.jsdelivr.net/npm/wordcloud@1.2.2/src/wordcloud2.js',
    ]);
  } finally {
    await browser.close();
  }
});

test('Settings saves the display options, refuses a bad palette in plain words, saves a good one and restyles native charts', { skip: !pw && 'playwright is not installed', timeout: 180000 }, async () => {
  const rt = createAddonRuntime(SRC, { spreadsheet: { name: 'T', sheets: { Data: [['Stage', 'Count'], ['A', 5], ['B', 3]] } }, timeZone: NY });
  rt.call('openSettings');
  const browser = await pw.chromium.launch();
  try {
    const { page, errors, settle } = await openUi(browser, rt, rt.lastUi(), { viewport: { width: 520, height: 900 } });
    assert.equal(await page.inputValue('#theme'), 'modern');
    assert.equal(await page.inputValue('#chartSize'), 'medium');
    assert.equal(await page.inputValue('#paletteName'), 'Chartify Classic (starting point)');

    await page.selectOption('#theme', 'dark');
    await page.selectOption('#chartSize', 'xlarge');
    await page.selectOption('#exportFormat', 'jpeg');
    await page.uncheck('#animations');
    await page.click('#saveBtn');
    await settle();
    assert.match(await page.textContent('#alertContainer'), /Settings saved/);
    assert.deepEqual(rt.callFromClient('getUserSettings'), { theme: 'dark', animations: false, tooltips: true, exportFormat: 'jpeg', chartSize: 'xlarge' });

    await page.fill('#paletteSeries2', 'notacolour');
    await page.click('#savePaletteBtn');
    await settle();
    assert.match(await page.textContent('#alertContainer'), /Series colour 2 is not a colour: "notacolour"/);
    assert.equal(rt.callFromClient('getBrandPalette').isCustom, false);

    await page.fill('#paletteName', 'Acme <b>brand</b>');
    await page.fill('#paletteSeries1', '#112233');
    await page.fill('#paletteSeries2', '#445566');
    await page.click('#savePaletteBtn');
    await settle();
    assert.match(await page.textContent('#alertContainer'), /Palette "Acme <b>brand<\/b>" saved for this spreadsheet/);
    assert.equal(await page.locator('#alertContainer b').count(), 0, 'the palette name is shown as text');
    assert.equal(rt.callFromClient('getBrandPalette').palette.series[0], '#112233');

    await page.click('#restyleBtn');
    await settle();
    assert.match(await page.textContent('#alertContainer'), /holds no native Google Sheets charts/);

    rt.eval(`(() => { const sheet = SpreadsheetApp.getActiveSheet(); sheet.insertChart(sheet.newChart().setChartType(Charts.ChartType.COLUMN).addRange(sheet.getRange('A1:B3')).setPosition(6, 1, 0, 0).build()); })()`);
    await page.fill('#restyleSheet', 'Data');
    await page.click('#restyleBtn');
    await settle();
    assert.match(await page.textContent('#alertContainer'), /Applied the "Acme <b>brand<\/b>" series colours to 1 native chart on "Data"/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
