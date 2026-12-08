// Unit tests for Chartify, run against the gas-mock Apps Script runtime: reading data for the sidebar
// (plain values, dates in the spreadsheet's time zone), validation, saved charts and counters, image
// export to Drive, settings, the brand palette and the five charts drawn into a sheet as cells.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createAddonRuntime } from '../tools/gas-mock/index.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const NY = 'America/New_York';
const midnightNY = (y, m, d) => new Date(Date.UTC(y, m - 1, d, 5));
const isDate = value => Object.prototype.toString.call(value) === '[object Date]';
const plain = value => JSON.parse(JSON.stringify(value));
const PIXEL_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const FUNNEL = () => [['Stage', 'Count'], ['Visitors', 1000], ['Sign-ups', 400], ['Paid', 100]];

function sheetWith(rows, options = {}) {
  return createAddonRuntime(SRC, { spreadsheet: { name: 'Test', sheets: { Data: rows } }, timeZone: NY, ...options });
}

const backgrounds = (rt, sheet, row, col, rows, cols) =>
  plain(rt.eval(`SpreadsheetApp.getActive().getSheetByName(${JSON.stringify(sheet)}).getRange(${row}, ${col}, ${rows}, ${cols}).getBackgrounds()`));
const fontColors = (rt, sheet, row, col, rows, cols) =>
  plain(rt.eval(`SpreadsheetApp.getActive().getSheetByName(${JSON.stringify(sheet)}).getRange(${row}, ${col}, ${rows}, ${cols}).getFontColors()`));
const draw = (rt, request) => rt.callFromClient('buildCellChart', { sourceRange: 'Data!A1:B4', ...request });
const savedPalette = rt => JSON.parse(rt.state.properties.document.get('chartify_brand_palette'));

const BRAND = {
  name: 'Acme',
  series: ['#112233', '#445566', '#778899'],
  accent: '#0a0a0a',
  neutral: '#888888',
  text: '#111111',
  positive: '#00aa00',
  negative: '#aa0000',
};

test('the manifest asks for the narrowest scopes and does not pin a time zone', () => {
  const manifest = JSON.parse(fs.readFileSync(`${SRC}appsscript.json`, 'utf8'));
  assert.equal(manifest.timeZone, 'Etc/UTC');
  assert.equal(manifest.runtimeVersion, 'V8');
  assert.deepEqual([...manifest.oauthScopes].sort(), [
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/script.container.ui',
    'https://www.googleapis.com/auth/spreadsheets.currentonly',
  ]);
  for (const file of fs.readdirSync(SRC).filter(f => /\.(gs|html)$/.test(f))) {
    assert.doesNotMatch(fs.readFileSync(`${SRC}${file}`, 'utf8'), /Africa\/Lagos|getScriptTimeZone/, `${file} has no hard-coded time zone`);
  }
});

test('the menu is built with createAddonMenu, opens the sidebar and both dialogs, and Export Chart opens the builder', () => {
  const rt = sheetWith(FUNNEL());
  const items = rt.open('NONE');
  assert.deepEqual(items.map(i => i.caption), ['Open Chart Builder', 'Chart Gallery', 'Export Chart', 'Settings', 'About']);
  assert.ok(rt.state.menus.every(menu => menu.isAddon));
  for (const item of items) assert.ok(rt.hasFunction(item.functionName), `${item.functionName} exists`);

  rt.call('openChartBuilder');
  rt.call('openChartGallery');
  rt.call('openSettings');
  rt.call('exportCurrentChart');
  assert.deepEqual(rt.state.ui.map(ui => [ui.type, ui.title]), [
    ['sidebar', 'Chartify - Chart Builder'], ['modal', 'Chart Gallery'], ['modal', 'Settings'], ['sidebar', 'Chartify - Chart Builder'],
  ]);

  rt.call('showAbout');
  assert.match(rt.state.alerts.at(-1).message ?? rt.state.alerts.at(-1).prompt ?? JSON.stringify(rt.state.alerts.at(-1)), /Chartify v1\.1\.0/);
});

test('getSelectedData returns plain values: dates become text in the spreadsheet time zone', () => {
  const rt = sheetWith([
    ['Day', 'Visits'],
    [midnightNY(2024, 1, 15), 120],
    [new Date(Date.UTC(2024, 0, 16, 18, 30)), 80],
  ]);
  rt.select('Data!A1:B3');
  const result = rt.callFromClient('getSelectedData');
  assert.ok(result, 'the sidebar receives a result, not null');
  assert.equal(result.success, true);
  assert.deepEqual(result.headers, ['Day', 'Visits']);
  assert.deepEqual(result.data, [['2024-01-15', 120], ['2024-01-16 13:30', 80]]);
  assert.deepEqual(result.rangeInfo, { sheet: 'Data', range: 'A1:B3', numRows: 3, numCols: 2 });
  assert.equal(plain(result.data).flat().filter(isDate).length, 0);
});

test('getSelectedData names blank headers by column and refuses a selection that is too small or too large', () => {
  const rt = sheetWith([['Region', ''], ['North', 5], ['South', 7]]);
  rt.select('Data!A1:B3');
  assert.deepEqual(rt.callFromClient('getSelectedData').headers, ['Region', 'Column B']);

  rt.select('Data!A1:A3');
  assert.match(rt.callFromClient('getSelectedData').error, /at least 2 rows and 2 columns/);
  rt.select('Data!A1:B1');
  assert.match(rt.callFromClient('getSelectedData').error, /at least 2 rows and 2 columns/);

  const big = [['A', 'B'], ...Array.from({ length: 5001 }, (_, i) => [`r${i}`, i])];
  const rtBig = sheetWith(big);
  rtBig.select('Data!A1:B5002');
  assert.match(rtBig.callFromClient('getSelectedData').error, /at most 5000 rows/);
});

test('getDataFromRange reads A1 or sheet-qualified ranges and explains a bad one', () => {
  const rt = createAddonRuntime(SRC, {
    spreadsheet: { name: 'T', sheets: { Data: FUNNEL(), Other: [['Name', 'Qty'], ['Pens', 3]] } },
    timeZone: NY,
  });
  rt.select('Data!A1:B4');
  assert.deepEqual(rt.callFromClient('getDataFromRange', 'A1:B3').data, [['Visitors', 1000], ['Sign-ups', 400]]);
  assert.deepEqual(rt.callFromClient('getDataFromRange', 'Other!A1:B2').data, [['Pens', 3]]);
  assert.match(rt.callFromClient('getDataFromRange', '').error, /valid range/);
  assert.match(rt.callFromClient('getDataFromRange', 'not a range').error, /not a range in this spreadsheet/);
  assert.match(rt.callFromClient('getDataFromRange', 'A1:A2').error, /at least 2 rows and 2 columns/);
});

test('validateDataForChart checks column counts, numbers and negatives instead of reading text as zero', () => {
  const rt = sheetWith(FUNNEL());
  const check = (type, headers, data) => rt.callFromClient('validateDataForChart', type, { headers, data });

  assert.equal(check('funnel', ['Stage', 'Count'], [['a', 5]]).isValid, true);
  assert.match(check('funnel', ['Stage', 'Count'], [['a', 'five']]).error, /Row 2 .* "five" in column 2 \(Count\) where a number is needed/);
  assert.match(check('funnel', ['Stage', 'Count'], [['a', 5], ['b', -1]]).error, /Row 3 .* cannot show negative values/);
  assert.equal(check('waterfall', ['Stage', 'Change'], [['a', 5], ['b', -1]]).isValid, true, 'a waterfall may fall');
  assert.match(check('sankey', ['From', 'To'], [['a', 'b']]).error, /at least 3 columns/);
  assert.match(check('sankey', ['From', 'To', 'N'], [['a', 'b', 'x']]).error, /column 3/);
  assert.match(check('bubble', ['X', 'Y', 'Size'], [[1, 2, 3]]).error, /at least 4 columns/);
  assert.match(check('radar', ['Axis', 'A', 'B'], [['Speed', 4, '']]).error, /Row 2 .* column 3/);
  assert.match(check('treemap', ['Part', 'Size'], []).error, /At least one row/);
  assert.match(check('sunburst', ['Region', 'Product', 'Sales'], [['N', 'Pens', 'lots']]).error, /column 3/);
  assert.match(check('nonsense', ['a', 'b'], [[1, 2]]).error, /Unsupported chart type/);
  assert.match(check('funnel', null, null).error, /Invalid data structure/);
});

test('every built-in sample passes its own chart type validation and the waterfall sample adds up', () => {
  const rt = sheetWith(FUNNEL());
  for (const type of ['sankey', 'sunburst', 'treemap', 'wordcloud', 'bubble', 'radar', 'waterfall', 'funnel']) {
    const sample = rt.callFromClient('getSampleData', type);
    assert.ok(sample.headers.length >= 2 && sample.data.length >= 2, `${type} sample has data`);
    const verdict = rt.callFromClient('validateDataForChart', type, sample);
    assert.equal(verdict.isValid, true, `${type}: ${verdict.error}`);
  }
  const waterfall = rt.callFromClient('getSampleData', 'waterfall');
  assert.equal(waterfall.data.reduce((sum, row) => sum + row[1], 0), 1540, 'the changes add up to the total the sidebar draws');
  assert.throws(() => rt.call('getSampleData', 'gantt'), /No sample data available/);
});

test('createChartConfig stores a sanitised configuration, keeps ids unique and rejects unknown types', () => {
  const rt = sheetWith(FUNNEL());
  const a = rt.call('createChartConfig', 'sankey', { theme: 'dark', title: 'x'.repeat(500), junk: 'drop me', showLegend: false });
  const b = rt.call('createChartConfig', 'sankey');
  assert.equal(a.success, true);
  assert.notEqual(a.chartId, b.chartId);
  assert.equal(a.config.options.title.length, 120);
  assert.equal(a.config.options.showLegend, false);
  assert.equal('junk' in a.config.options, false);
  assert.equal(b.config.theme, 'modern', 'options are optional');
  assert.match(rt.call('createChartConfig', 'gantt').error, /Unsupported chart type/);
});

test('the saved chart list keeps the newest 50, lists newest first and deleting removes one', () => {
  const rt = sheetWith(FUNNEL());
  const ids = [];
  for (let i = 0; i < 53; i++) ids.push(rt.call('createChartConfig', 'funnel', { title: `chart ${i}` }).chartId);
  const charts = rt.callFromClient('getAllCharts');
  assert.equal(charts.length, 50);
  assert.equal(charts[0].id, ids[52], 'newest first');
  assert.equal(charts.at(-1).id, ids[3], 'the three oldest were dropped');
  assert.equal(rt.state.properties.document.has(`chartify_config_${ids[0]}`), false, 'their configurations were removed too');

  assert.deepEqual(rt.callFromClient('deleteChart', ids[10]), { success: true });
  assert.equal(rt.callFromClient('getAllCharts').length, 49);
  assert.equal(rt.callFromClient('getAllCharts').some(c => c.id === ids[10]), false);
});

test('exporting an image saves it in the Chartify Exports folder, places it beside the data and records it', () => {
  const rt = sheetWith(FUNNEL());
  const result = rt.callFromClient('exportChartImage', null, PIXEL_PNG, { chartType: 'treemap', options: { theme: 'classic', title: 'Sales' } });
  assert.equal(result.success, true);
  assert.equal(result.inserted, true);
  assert.match(result.fileName, /^chartify_treemap_chart_[0-9a-f]+\.png$/);
  assert.equal(rt.state.images.length, 1);
  assert.deepEqual(plain(rt.state.images[0]), { sheet: 'Data', column: 4, row: 1, source: 'blob' }, 'placed two columns right of the data (data ends in column B), in row 1');

  const folders = rt.eval(`(() => { const f = DriveApp.getFoldersByName('Chartify Exports'); const out = []; while (f.hasNext()) { const folder = f.next(); const files = folder.getFiles(); const names = []; while (files.hasNext()) names.push(files.next().getName()); out.push(names); } return out; })()`);
  assert.deepEqual(plain(folders), [[result.fileName]]);

  const charts = rt.callFromClient('getAllCharts');
  assert.equal(charts.length, 1);
  assert.equal(charts[0].fileName, result.fileName);
  assert.match(charts[0].fileUrl, /^https:\/\/drive\.google\.com\//);
  assert.equal(charts[0].theme, 'classic');
  assert.equal(rt.callFromClient('getChartAnalytics').exportsCount, 1);

  rt.callFromClient('exportChartImage', null, PIXEL_PNG, { chartType: 'treemap' });
  const again = rt.eval(`(() => { const f = DriveApp.getFoldersByName('Chartify Exports'); let n = 0; while (f.hasNext()) { f.next(); n++; } return n; })()`);
  assert.equal(again, 1, 'the folder is reused, not recreated');
});

test('exporting accepts JPEG and refuses anything that is not a PNG or JPEG data URL, or is too large', () => {
  const rt = sheetWith(FUNNEL());
  const jpeg = rt.callFromClient('exportChartImage', null, PIXEL_PNG.replace('image/png', 'image/jpeg'), { chartType: 'funnel' });
  assert.equal(jpeg.success, true);
  assert.match(jpeg.fileName, /\.jpg$/);

  assert.match(rt.callFromClient('exportChartImage', null, '', { chartType: 'funnel' }).error, /No chart image/);
  assert.match(rt.callFromClient('exportChartImage', null, 'data:text/html;base64,PGI+', { chartType: 'funnel' }).error, /PNG or JPEG/);
  assert.match(rt.callFromClient('exportChartImage', null, 'https://example.com/x.png', { chartType: 'funnel' }).error, /PNG or JPEG/);
  assert.match(rt.callFromClient('exportChartImage', null, PIXEL_PNG, { chartType: 'unknown' }).error, /Unsupported chart type/);
  assert.match(rt.callFromClient('exportChartImage', null, 'data:image/png;base64,' + 'A'.repeat(14000001), { chartType: 'funnel' }).error, /too large/);
  assert.equal(rt.callFromClient('getAllCharts').length, 1, 'only the valid export was recorded');
});

test('an image the sheet refuses is still saved in Drive and the result says so', () => {
  const rt = sheetWith(FUNNEL());
  rt.eval(`SpreadsheetApp.getActiveSheet = (function (original) { return function () { const sheet = original.call(this); sheet.insertImage = function () { throw new Error('Image is too large'); }; return sheet; }; })(SpreadsheetApp.getActiveSheet)`);
  const result = rt.callFromClient('exportChartImage', null, PIXEL_PNG, { chartType: 'sankey' });
  assert.equal(result.success, true);
  assert.equal(result.inserted, false);
  assert.match(result.insertNote, /Image is too large.*saved in Drive/);
});

test('settings default sensibly, validate every choice, ignore unknown keys and persist', () => {
  const rt = sheetWith(FUNNEL());
  assert.deepEqual(rt.callFromClient('getUserSettings'), { theme: 'modern', animations: true, tooltips: true, exportFormat: 'png', chartSize: 'medium' });

  const saved = rt.callFromClient('updateUserSettings', { theme: 'dark', chartSize: 'xlarge', exportFormat: 'jpeg', animations: false, tooltips: false, autoExport: true, evil: 'x' });
  assert.equal(saved.success, true);
  assert.deepEqual(rt.callFromClient('getUserSettings'), { theme: 'dark', animations: false, tooltips: false, exportFormat: 'jpeg', chartSize: 'xlarge' });
  assert.equal(JSON.stringify(plain(JSON.parse(rt.state.properties.document.get('chartify_user_settings')))).includes('evil'), false);

  assert.match(rt.callFromClient('updateUserSettings', { theme: 'neon' }).error, /themes/);
  assert.match(rt.callFromClient('updateUserSettings', { chartSize: 'huge' }).error, /image sizes/);
  assert.match(rt.callFromClient('updateUserSettings', { exportFormat: 'pdf' }).error, /PNG or JPEG/);
  assert.equal(rt.callFromClient('getUserSettings').theme, 'dark', 'a refused update changes nothing');
});

test('counters count drawn and exported charts, ignore made-up actions and show dates in the spreadsheet time zone', () => {
  const rt = sheetWith(FUNNEL());
  assert.deepEqual(plain(rt.callFromClient('getChartAnalytics')), { totalCharts: 0, chartTypes: {}, exportsCount: 0, lastUsed: null, lastUsedText: '' });
  rt.callFromClient('updateAnalytics', 'create_chart', 'funnel');
  rt.callFromClient('updateAnalytics', 'create_chart', 'bogus type'.repeat(100));
  rt.callFromClient('updateAnalytics', 'delete_everything', 'funnel');
  const analytics = rt.callFromClient('getChartAnalytics');
  assert.equal(analytics.totalCharts, 2);
  assert.deepEqual(analytics.chartTypes, { funnel: 1, other: 1 });
  assert.match(analytics.lastUsedText, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  const offset = new Date(analytics.lastUsed);
  const expected = new Intl.DateTimeFormat('en-CA', { timeZone: NY, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(offset).replace(',', '');
  assert.equal(analytics.lastUsedText, expected.replace(/\//g, '-'));
});

test('the brand palette: a built-in starting point, strict hex validation, and it persists per document', () => {
  const rt = sheetWith(FUNNEL());
  const start = rt.callFromClient('getBrandPalette');
  assert.equal(start.isCustom, false);
  assert.equal(rt.callFromClient('getBuiltInPalettes').palettes.length, 3);

  assert.match(rt.callFromClient('saveBrandPalette', { ...BRAND, series: ['#112233'] }).error, /at least 2 series colours/);
  assert.match(rt.callFromClient('saveBrandPalette', { ...BRAND, series: ['#112233', 'rebeccapurple'] }).error, /Series colour 2 is not a colour/);
  assert.match(rt.callFromClient('saveBrandPalette', { ...BRAND, accent: 'blue' }).error, /Accent \/ highlight is not a colour/);
  assert.match(rt.callFromClient('saveBrandPalette', { ...BRAND, name: '   ' }).error, /Give the palette a name/);
  assert.equal(rt.callFromClient('getBrandPalette').isCustom, false, 'nothing was saved by the refusals');

  const ok = rt.callFromClient('saveBrandPalette', { ...BRAND, series: ['123', '#ABCDEF', ''], accent: 'FFF' });
  assert.equal(ok.success, true);
  assert.deepEqual(ok.palette.series, ['#112233', '#abcdef']);
  assert.equal(ok.palette.accent, '#ffffff');
  assert.equal(rt.callFromClient('getBrandPalette').isCustom, true);

  rt.state.properties.document.set('chartify_brand_palette', '{"name":"broken"}');
  const broken = rt.callFromClient('getBrandPalette');
  assert.equal(broken.isCustom, false);
  assert.match(broken.warning, /could not be read/);
});

test('the brand palette restyles native charts and says plainly when a sheet has none', () => {
  const rt = sheetWith(FUNNEL());
  rt.callFromClient('saveBrandPalette', BRAND);
  assert.match(rt.callFromClient('applyBrandPaletteToSheetCharts', '').error, /holds no native Google Sheets charts/);
  assert.match(rt.callFromClient('applyBrandPaletteToSheetCharts', 'Nope').error, /no sheet named "Nope"/);

  rt.eval(`(() => { const sheet = SpreadsheetApp.getActiveSheet(); sheet.insertChart(sheet.newChart().setChartType(Charts.ChartType.COLUMN).addRange(sheet.getRange('A1:B4')).setPosition(6, 1, 0, 0).build()); })()`);
  const result = rt.callFromClient('applyBrandPaletteToSheetCharts', 'Data');
  assert.equal(result.success, true, result.error);
  assert.equal(result.updated, 1);
  assert.match(result.message, /Applied the "Acme" series colours to 1 native chart on "Data"/);
});

test('cell charts: the catalogue lists the five types with their data shape', () => {
  const rt = sheetWith(FUNNEL());
  const catalogue = rt.callFromClient('getCellChartTypes');
  assert.deepEqual(catalogue.types.map(t => t.id), ['funnel', 'bullet', 'waffle', 'box', 'dumbbell']);
  assert.ok(catalogue.types.every(t => t.shape && t.draws));
  assert.equal(catalogue.trackCells, 40);
});

test('a funnel is drawn on a new sheet wider than the default grid, with exact shares and the palette colours', () => {
  const rt = sheetWith(FUNNEL());
  rt.callFromClient('saveBrandPalette', BRAND);
  const result = draw(rt, { chartType: 'funnel', title: 'Signup funnel', numberFormat: '#,##0' });
  assert.equal(result.success, true, result.error);
  assert.equal(result.columns, 44, 'wider than the 26 columns a new sheet starts with');
  assert.equal(result.sheetName, 'Chartify Chart');
  assert.equal(rt.spreadsheet._activeSheet._name, 'Chartify Chart', 'the chart sheet is shown');

  const values = rt.values('Chartify Chart');
  assert.equal(values[0][0], 'Signup funnel');
  assert.deepEqual(values[2].slice(0, 4), ['Stage', 'Value', 'Share of first', 'Share of previous']);
  assert.deepEqual(values[3].slice(0, 4), ['Visitors', 1000, 1, '']);
  assert.deepEqual(values[4].slice(0, 4), ['Sign-ups', 400, 0.4, 0.4]);
  assert.deepEqual(values[5].slice(0, 4), ['Paid', 100, 0.1, 0.25]);

  // The widest stage fills the 40-cell track in the first series colour; narrower stages are centred.
  const first = backgrounds(rt, 'Chartify Chart', 4, 5, 1, 40)[0];
  assert.equal(first.filter(c => c === '#112233').length, 40);
  const last = backgrounds(rt, 'Chartify Chart', 6, 5, 1, 40)[0];
  assert.equal(last.filter(c => c === '#778899').length, 4);
  assert.equal(last[18], '#778899', 'a stage a tenth the size sits in the middle of the track');
  assert.equal(backgrounds(rt, 'Chartify Chart', 1, 1, 1, 1)[0][0], '#0a0a0a', 'title band uses the accent');
});

test('labels on dark cells are light and labels on light cells use the palette text colour', () => {
  const rt = sheetWith(FUNNEL());
  rt.callFromClient('saveBrandPalette', BRAND);
  draw(rt, { chartType: 'funnel' });
  assert.equal(fontColors(rt, 'Chartify Chart', 1, 1, 1, 1)[0][0], '#ffffff', 'white on the near-black title band');
  assert.equal(fontColors(rt, 'Chartify Chart', 4, 1, 1, 1)[0][0], '#111111', 'palette text on a white cell');
});

test('text that looks like a formula in the source is written as text, never as a live formula', () => {
  const rt = sheetWith([['Stage', 'Count'], ["'=IMPORTXML(\"https://example.com\",\"//a\")", 10], ["'+cmd|' /c calc'!A0", 5], ["'@SUM(1)", 1]]);
  const result = draw(rt, { chartType: 'funnel', title: '=HYPERLINK("https://example.com","click")' });
  assert.equal(result.success, true, result.error);
  assert.equal(rt.formulas('Chartify Chart').length, 0, 'no cell on the chart sheet holds a formula');
  const values = rt.values('Chartify Chart');
  assert.equal(values[0][0], '=HYPERLINK("https://example.com","click")');
  assert.equal(values[3][0], '=IMPORTXML("https://example.com","//a")');
  assert.equal(values[4][0], "+cmd|' /c calc'!A0");
});

test('drawing asks before it replaces an existing chart sheet and leaves it alone on NO', () => {
  const declined = sheetWith(FUNNEL(), { uiResponses: { alert: 'NO' } });
  assert.equal(draw(declined, { chartType: 'funnel' }).success, true);
  const before = declined.values('Chartify Chart');
  const refused = draw(declined, { chartType: 'funnel', title: 'Second try' });
  assert.equal(refused.success, false);
  assert.equal(refused.cancelled, true);
  assert.match(refused.message, /left exactly as it was/);
  assert.deepEqual(declined.values('Chartify Chart'), before);
  assert.match(declined.state.alerts.at(-1).message ?? JSON.stringify(declined.state.alerts.at(-1)), /Chartify Chart/);

  const accepted = sheetWith(FUNNEL(), { uiResponses: { alert: 'YES' } });
  draw(accepted, { chartType: 'funnel' });
  assert.equal(draw(accepted, { chartType: 'funnel', title: 'Second try' }).success, true);
  assert.equal(accepted.values('Chartify Chart')[0][0], 'Second try');
});

test('the chart sheet cannot be the data sheet and a failed draw leaves no empty sheet behind', () => {
  const rt = sheetWith(FUNNEL());
  assert.match(draw(rt, { chartType: 'funnel', targetSheet: 'Data' }).error, /different sheet name/);
  assert.match(draw(rt, { chartType: 'funnel', targetSheet: 'x'.repeat(101) }).error, /at most 100 characters/);
  assert.match(draw(rt, { chartType: 'funnel', sourceRange: 'ZZ' }).error, /"ZZ" is not a range in this spreadsheet/);
  assert.match(draw(rt, { chartType: 'pie' }).error, /Choose a chart type/);
  assert.deepEqual(rt.sheetNames(), ['Data'], 'nothing was created by any refusal');
});

test('cell charts name the row and column when the data does not fit', () => {
  const rt = sheetWith([['Stage', 'Count'], ['A', 10], ['B', 'n/a'], ['C', 3]]);
  assert.match(draw(rt, { chartType: 'funnel' }).error, /Row 3 .*"n\/a" in column 2 where a number is needed/);
  assert.match(draw(rt, { chartType: 'waffle', sourceRange: 'Data!A1:A4' }).error, /exactly 2 columns/);
  assert.match(draw(rt, { chartType: 'dumbbell' }).error, /exactly 3 columns/);
  assert.match(draw(rt, { chartType: 'bullet' }).error, /at least 4 columns/);
  const negative = sheetWith([['Stage', 'Count'], ['A', 10], ['B', -2]]);
  assert.match(draw(negative, { chartType: 'funnel', sourceRange: 'Data!A1:B3' }).error, /cannot be negative/);
  const zero = sheetWith([['Stage', 'Count'], ['A', 0], ['B', 0]]);
  assert.match(draw(zero, { chartType: 'funnel', sourceRange: 'Data!A1:B3' }).error, /every stage .* zero|Every stage/i);
  assert.match(draw(sheetWith([['Stage', 'Count'], ['A', 3]]), { chartType: 'funnel', sourceRange: 'Data!A1:B2' }).error, /at least 2 stages/);
});

test('a waffle always fills exactly 100 cells, handed out by largest remainder', () => {
  const rt = sheetWith([['Channel', 'Orders'], ['Web', 1], ['Store', 1], ['Phone', 1]]);
  const result = draw(rt, { chartType: 'waffle', sourceRange: 'Data!A1:B4' });
  assert.equal(result.success, true, result.error);
  const grid = backgrounds(rt, 'Chartify Chart', 4, 1, 10, 10).flat();
  const empty = new Set(grid.filter(c => !['#1a73e8', '#12b5cb', '#7cb342'].includes(c)));
  assert.equal(empty.size <= 1, true);
  const counts = ['#1a73e8', '#12b5cb', '#7cb342'].map(color => grid.filter(c => color === c).length);
  assert.equal(counts.reduce((a, b) => a + b, 0), 100, 'no empty cell is left');
  assert.deepEqual([...counts].sort(), [33, 33, 34]);
  const legend = rt.values('Chartify Chart').slice(3, 6).map(r => r.slice(11, 15));
  assert.deepEqual(legend.map(r => r[3]).sort(), [33, 33, 34]);
  assert.match(draw(sheetWith(Array.from({ length: 12 }, (_, i) => i ? [`c${i}`, 1] : ['A', 'B'])), { chartType: 'waffle', sourceRange: 'Data!A1:B12' }).error, /at most 10 categories/);
});

test('box and whisker summarises each column with interpolated quartiles on a shared scale', () => {
  const rt = sheetWith([['Team A', 'Team B'], [1, 10], [2, 20], [3, 30], [4, 40], [5, 50], ['', 60]]);
  const result = draw(rt, { chartType: 'box', sourceRange: 'Data!A1:B7' });
  assert.equal(result.success, true, result.error);
  const rows = rt.values('Chartify Chart');
  assert.deepEqual(rows[3].slice(0, 7), ['Team A', 1, 2, 3, 4, 5, 5]);
  assert.deepEqual(rows[4].slice(0, 7), ['Team B', 10, 22.5, 35, 47.5, 60, 6]);
  assert.match(draw(sheetWith([['A'], [1], [2], [3]]), { chartType: 'box', sourceRange: 'Data!A1:A4' }).error, /at least 5/);
  assert.match(draw(sheetWith([['A'], [1], [2], [3], [4], ['x']]), { chartType: 'box', sourceRange: 'Data!A1:A6' }).error, /Box plots read numbers only/);
});

test('bullet charts colour the bar by whether the target was reached and mark the target', () => {
  const rt = sheetWith([['Measure', 'Actual', 'Target', 'Poor', 'Good', 'Great'], ['Revenue', 90, 80, 50, 80, 100], ['Churn', 40, 70, 50, 80, 100]]);
  const result = draw(rt, { chartType: 'bullet', sourceRange: 'Data!A1:F3' });
  assert.equal(result.success, true, result.error);
  const reached = backgrounds(rt, 'Chartify Chart', 5, 4, 1, 40)[0];
  const missed = backgrounds(rt, 'Chartify Chart', 8, 4, 1, 40)[0];
  assert.ok(reached.includes('#188038'), 'positive colour when the actual reaches the target');
  assert.ok(missed.includes('#c5221f'), 'negative colour when it falls short');
  assert.ok(reached.includes('#202124') && missed.includes('#202124'), 'the target cell is marked');
  assert.match(draw(sheetWith([['M', 'A', 'T', 'B1', 'B2'], ['x', 1, 2, 50, 40]]), { chartType: 'bullet', sourceRange: 'Data!A1:E2' }).error, /Band limits must ascend/);
});

test('dumbbells show the change coloured by direction and refuse headerless text', () => {
  const rt = sheetWith([['Region', 'Before', 'After'], ['North', 10, 30], ['South', 40, 20], ['East', 5, 5]]);
  const result = draw(rt, { chartType: 'dumbbell', sourceRange: 'Data!A1:C4' });
  assert.equal(result.success, true, result.error);
  const rows = rt.values('Chartify Chart');
  assert.deepEqual([rows[3][3], rows[4][3], rows[5][3]], [20, -20, 0]);
  assert.equal(rows[2][1], 'Before');
  const changeColors = backgrounds(rt, 'Chartify Chart', 4, 4, 3, 1).flat();
  assert.notEqual(changeColors[0], changeColors[1], 'up and down are different colours');
  assert.equal(changeColors[2], '#ffffff', 'no change has no colour');
});

test('a header-only or empty sheet gives a friendly message', () => {
  const rt = sheetWith([['Stage', 'Count']]);
  assert.match(draw(rt, { chartType: 'funnel', sourceRange: 'Data!A1:B1' }).error, /holds no data rows once blank rows and the header are set aside/);
  rt.select('Data!A1:B1');
  assert.match(rt.callFromClient('getSelectedData').error, /at least 2 rows/);
  const none = sheetWith([['x']]);
  assert.equal(none.callFromClient('getAllCharts').length, 0);
});

test('chart ids come from a UUID, so two charts made in the same millisecond cannot collide', () => {
  const rt = sheetWith(FUNNEL());
  const ids = new Set();
  for (let i = 0; i < 30; i++) ids.add(rt.call('createChartConfig', 'sankey').chartId);
  assert.equal(ids.size, 30);
});
