# Chartify test report

Version 1.1.0, 2026-12-08. Line numbers in the bug list refer to the owner's August 2026 version
of the files (`Code.gs`, `Sidebar.html`, `Gallery.html`, `appsscript.json`) that this version was
built on. There was no earlier reviewed version of Chartify, so everything here is a first
review.

## How it was tested

| Suite | Command | Result |
|---|---|---|
| Static checks (syntax, sidebar/server wiring, menu handlers, Apps Script API typecheck, manifest scopes, XSS heuristics) | `npm test`, `npm run check` | 0 errors, 0 warnings |
| Runtime smoke tests (loads, menu in every auth mode, every menu item runs on a sample sheet) | `npm test` | pass |
| Unit tests (`test/chartify.test.mjs`, mock Apps Script runtime) | `npm test` | 29 tests, all pass |
| Generic browser test (sidebar, Gallery and Settings rendered in Chromium, every visible button clicked) | `npm run test:ui` | 3 pages, no errors |
| Browser flow tests (`test-ui/chartify-flows.test.mjs`, real Chart.js, d3, d3-sankey and wordcloud2 served from `node_modules` in place of the CDN) | `npm run test:ui` | 8 tests, all pass |

`npm test`: 42 tests, 42 pass, 0 fail. `npm run test:ui`: 12 tests, 12 pass, 0 fail.

The owner's own checkers (`wiring`, `smoke`, `ux`, `xss`, `honesty`, `callgraph`, `scopes`,
`apisig`, `run`, `idtest`, `crud`, `formula`, `injection`, `undo`, `finance`, `logic`, `tz`,
`locale`, `silent`, `stub`, `dead`, `blast`, `preview`) were run on the final `src/` files: every
one reports no findings for Chartify (the checkers that do not apply, such as `finance` or
`undo`, found nothing to exercise). `dead` flagged `getVersion()`, which nothing called; it was
removed.

### Unit tests

1. The manifest has exactly the three narrowest scopes, `Etc/UTC` as time zone, and no source
   file names a time zone.
2. The menu uses `createAddonMenu`, works before authorization, every item has a handler, the
   sidebar and both dialogs open, and Export Chart opens the Chart Builder.
3. `getSelectedData` returns plain data and dates arrive as text in the spreadsheet's time zone
   (midnight in New York is `2024-01-15`, 18:30 UTC is `2024-01-16 13:30`).
4. Blank headers become "Column B"; a one-column or one-row selection and a range of more than
   5,000 data rows get a friendly message.
5. `getDataFromRange` reads `A1:B3` on the current sheet and `Other!A1:B2`; empty and invalid
   ranges are explained.
6. `validateDataForChart` per chart type: column counts, text where a number is needed (with row
   and column), negatives where not allowed (and allowed for waterfall), empty data, unknown type.
7. Every sample passes its own validation, and the waterfall sample's changes add up to 1540.
8. `createChartConfig` sanitises options, caps the title, ignores unknown options, rejects unknown
   chart types.
9. The saved list keeps the newest 50, lists newest first, removes dropped configurations, and
   deleting works.
10. Export saves a PNG in the `Chartify Exports` folder, inserts the image beside the data, records
    the file for the Gallery and counts the export; the folder is reused.
11. Export accepts JPEG and refuses an empty image, other MIME types, a URL, an unknown chart type
    and an image over the size limit.
12. When Sheets refuses the image, the export still succeeds and says the image is in Drive.
13. Settings: defaults, validation of every choice, unknown keys ignored, a refused update changes
    nothing.
14. Counters: drawn and exported charts, made-up actions ignored, unknown types counted as
    "other", last-used time in the spreadsheet's time zone.
15. Brand palette: built-ins, strict hex validation with the slot named, short hex and case
    normalisation, a broken stored palette falls back with a warning.
16. Restyling native charts: a clear message for a sheet without charts or an unknown sheet, and a
    real chart is restyled.
17. The cell chart catalogue.
18. A funnel on a new sheet: 44 columns on a sheet that starts with 26, exact shares, palette
    colours on the track, centred bands, accent title band, the chart sheet is shown.
19. Label colours: light on the dark title band, palette text on white.
20. Formula-looking labels and titles are written as text (`=IMPORTXML`, `+cmd`, `@SUM`).
21. Drawing over an existing chart sheet asks first, NO leaves it untouched, YES replaces it.
22. The chart sheet cannot be the data sheet; over-long names, bad ranges and unknown types are
    refused and leave no sheet behind.
23. Data errors name the row and column, for every cell chart type; negative, all-zero and
    single-stage data are explained.
24. Waffle: exactly 100 cells whatever the shares (three equal categories become 33/33/34), the
    legend adds up, and more than 10 categories are refused.
25. Box and whisker: interpolated quartiles, uneven columns, fewer than five numbers and text.
26. Bullet: positive/negative bar colour against the target, the target cell, band order.
27. Dumbbell: change column and its colours, header names.
28. Header-only and empty ranges.
29. Chart ids do not collide.

### Browser flow tests

1. The sidebar draws all eight chart types from sample data with the real libraries, shows the
   canvas only for canvas charts, enables Export, and never scrolls sideways at 300 px.
2. Charting the user's own range: dates arrive (they used to arrive as `null` and crash), HTML in
   headers and cells is shown as text, a bad range and text-for-numbers are explained, and
   choosing another type removes the old chart and disables Export.
3. Saved settings are applied when the sidebar opens; theme, tooltips, title, labels and palette
   changes redraw SVG and canvas charts.
4. Export at Medium PNG (800x600, read back from the PNG header), Small JPEG (JPEG signature) and
   Large PNG (1200x900) from a Chart.js chart, an SVG chart and a word cloud; the image is
   placed in the sheet; the Gallery lists the exports with an Open in Drive link and Remove works.
5. Sheet Charts: type list, data shape, drawing a funnel, plain-language errors, a custom number
   format reaches the cells.
6. A chart library that cannot be loaded gives a message naming the library; sheet charts keep
   working without any library.
7. Only the four pinned libraries are requested, only from `cdn.jsdelivr.net`.
8. Settings: saving options, a bad palette colour is explained, a palette name with HTML shows as
   text, restyling native charts.

## What the owner's version had already fixed

Compared with the January original (651-line `Code.gs`, 1323-line `Sidebar.html`): the Gallery and
Settings dialogs now exist; `createSunburstChart`, `createWaterfallChart` and `createFunnelChart`
are defined; `createChartConfig` no longer dereferences `chartOptions.theme` when no options are
given; export creates a config for the chart on screen instead of looking up `'temp_chart_id'`,
and writes to a `Chartify Exports` folder instead of the Drive root; `onInstall` was added;
`escapeHtml` is used in the pages; and the brand palette, five cell-drawn charts (funnel, bullet,
waffle, box, dumbbell), native chart restyling and sample data were added. All of this was kept.

## Bugs still present in the owner's version, fixed here

| # | Owner's file:line | Symptom | Fix |
|---|---|---|---|
| 1 | `Code.gs:92-117` (`getSelectedData`) | Returns `Date` objects, so the sidebar receives `null` and crashes whenever the selection holds a date; also returned the data twice (`rawValues`) | Dates become text in the spreadsheet's time zone; one copy; 5,000-row limit |
| 2 | `Code.gs:135` (`getDataFromRange`) | Same `Date` problem; `Sheet!A1:B3` is not accepted by `Sheet.getRange`; invalid ranges give a raw error | Shared reader, A1 on the current sheet or `Sheet!A1` through the spreadsheet |
| 3 | `Code.gs:1472` (`paintCanvas_`) | Every chart is up to 44 columns wide and a new sheet has 26: "The coordinates of the range are outside the dimensions of the sheet" | Columns and rows are inserted first |
| 4 | `Code.gs:1173` | A failed draw leaves an empty "Chartify Chart" sheet behind | The new sheet is deleted when painting fails |
| 5 | `Code.gs:1424` (`putText_`) | Labels and titles that start with `=`, `+`, `-` or `@` become live formulas (formula injection) | `safeCellText_` prefixes an apostrophe to text; numbers untouched |
| 6 | `Code.gs:1207` | A typed range with no sheet name does not mean the visible sheet | Resolved against the active sheet |
| 7 | `Code.gs:184`, `221-245` | Ids come from the clock (collide in one millisecond); the saved list is unbounded and will exceed the 9 KB property limit; no lock | UUID ids, newest 50 kept, document lock |
| 8 | `Code.gs:453-459`, `502-513` | Settings and counters store whatever the page sends | Whitelist and validation; unknown types count as "other"; document lock |
| 9 | `Code.gs:665` | Waterfall sample's "Closing 1540" is a total but is drawn as a change (3080) | Sample has only changes, the chart adds a Total bar |
| 10 | `Code.gs:393` | Export image is inserted over B2; an image Sheets refuses fails the whole export after the file was saved | Placed beside the data; failure reported but the Drive file is kept |
| 11 | `Code.gs:40`, `Sidebar.html` widths of 350 | `setWidth(400)` is ignored (sidebars are 300 px) and the d3 charts overflow sideways | Charts size to the sidebar |
| 12 | `appsscript.json:2`, `:9` | Time zone `Africa/Lagos`; full `drive` scope for files Chartify creates itself | `Etc/UTC`; `drive.file` |
| 13 | `Code.gs:703` | About says "No external servers - all processing is client-side" while four libraries are loaded from CDNs | Accurate wording |
| 14 | `Sidebar.html:1271` | Sankey nodes use `attr("fill", array)`: invalid, nodes are black; links ignore the palette | Per-node colour, links take the colour of the node they leave; loops explained |
| 15 | `Sidebar.html:1305-1309` | Word cloud weight `size^2.3 * width / 1024`: frequency 48 gives ~2,500 px words, and the colours use `Math.random` | Weight is the share of the largest frequency; the colour comes from the word |
| 16 | `Sidebar.html:1158` | Bubble radius is `sqrt(size) * 5` (107 px for 460) and the Category column is unused | Radius scaled to the largest bubble; one dataset per category |
| 17 | `Sidebar.html:1186` | Every radar series has the same colour | One colour per series |
| 18 | `Sidebar.html:1105` and `:540` | A canvas chart stays visible behind a later SVG chart, and Export reads the destroyed chart | The chart on screen is cleared on every change of type or data |
| 19 | `Sidebar.html:941-947` | Opening with no selection shows an error and silently loads sample data; so does a failed load | Quiet open; sample data only on request and labelled "Sample data" |
| 20 | `Sidebar.html:1030-1036`, `:1597` | The Theme choice does nothing; Title, Tooltips, Labels and Palette reach canvas charts only | Themes style every chart; every option redraws every type |
| 21 | `Sidebar.html:691-705`, `Code.gs:424-441` | Settings (theme, animations, tooltips, format, size) and the sidebar's Export Format and Image Size are written and never read; export is always a small PNG; SVG and PDF were offered and not implemented | Settings applied on open; format and size honoured; PNG and JPEG only |
| 22 | `Code.gs` `validateDataForChart` | Text is read as zero (`parseFloat(x) \|\| 0`); only column counts were checked | Numeric and sign checks that name the row and column |
| 23 | `Gallery.html:201`, `:232`, `:240` | Dates in the browser's time zone; `onclick` built from an id; stat labelled "Saved Charts" counts sheet charts | Server-formatted dates; data attribute and one listener; labels match what is counted |
| 24 | `Code.gs` `exportCurrentChart` | Menu item only shows a message pointing to the sidebar | Opens the sidebar |
| 25 | `Settings.html` | `applyBrandPaletteToSheetCharts` could not be reached from the UI | Button added |
| 26 | `Code.gs:173`, `Code.gs:631` | "Supported" chart types and samples for Likert, Marimekko, timeline and Gantt that no page draws | Removed |

## Features ported or removed

Nothing was ported: there was no reviewed version. Nothing of the owner's was removed except the
unrendered Likert, Marimekko, timeline and Gantt entries (26), the unused `include()` and
`getVersion()` helpers, the never-read `autoExport` setting, and the SVG and PDF export options
that were never implemented (21).

## Known limitations

- The sidebar charts need the CDN. Without network access to `cdn.jsdelivr.net` they show a
  message; the five cell-drawn charts do not need it.
- Chart.js charts are rasterised at screen size and scaled to the export size, so Large and Extra
  Large are not sharper for bubble, radar, waterfall and funnel charts. Sankey, sunburst and
  treemap export from vectors.
- Sheets limits the size of an inserted image; a large export is still saved in Drive.
- With the `drive.file` scope Chartify cannot see a pre-existing folder called "Chartify Exports"
  that it did not create; it creates its own.
- Cell-drawn charts replace the whole target sheet (after a confirmation); they are not updated
  when the data changes.

## Checker disagreements and mock gaps

- The owner's `scopes.js` accepts the full `drive` scope for `DriveApp`; `drive.file` is enough
  for files the add-on creates and is the narrower, non-restricted scope, so it is used.
- The mock's `getUi().alert` always answers with `uiResponses.alert`; the confirmation text is
  checked, not a real dialog.
- The mock has no `insertImage` size limit. Test 12 forces a refusal to cover that path.
- The harness's own CDN map (`tools/ui-harness.mjs`) resolves `chart.js/dist/chart.umd.js` through
  the package's `exports`, which blocks that path, so the generic UI test runs without the
  libraries. `chartify-flows.test.mjs` reads the files from `node_modules` itself.
- Playwright reports some of the library URLs more than once during one page load; the test
  compares the set of distinct URLs.

## Manual checklist for real Google Sheets

1. Install, open **Extensions > Chartify**: the menu shows Open Chart Builder, Chart Gallery, Export
   Chart, Settings, About; the first run asks for exactly three permissions.
2. Put a header row and a few dates and numbers in a sheet, select them, open the Chart Builder:
   the range loads (no error), dates show as `yyyy-mm-dd`.
3. For each of the eight chart types, use the matching shape from the README and click Generate
   Chart. Check the chart fits the 300 px sidebar. Try the Dark theme and a title.
4. Export a PNG at Medium: a file appears in a **Chartify Exports** folder in Drive and the image
   appears two columns to the right of your data. Export a JPEG at Extra Large: if Sheets refuses
   the image, the message says it is saved in Drive.
5. Open Chart Gallery: the export is listed with the time in the spreadsheet's time zone and an
   Open in Drive link; Remove takes it off the list.
6. Settings: change theme, export size and format, Save, reload the sheet, reopen the sidebar and
   check they are applied. Save a brand palette, then use Restyle charts after inserting a native
   chart.
7. Sheet Charts: draw each of funnel, bullet, waffle, box and dumbbell from the shape shown. Check
   the new sheet is wide enough (44 columns), the labels are readable on dark cells, and drawing
   again asks before replacing.
8. Put `=HYPERLINK("https://example.com","x")` typed as text (with a leading apostrophe) in a
   label cell and draw a funnel: the label shows as text.
9. Turn the network off (or block jsDelivr) and generate a Sankey chart: a message names the
   library; a sheet chart still draws.
10. Open the spreadsheet as a user in another time zone and check the Gallery times follow the
    spreadsheet's time zone setting (File > Settings).
