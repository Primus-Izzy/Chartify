# Chartify

**Author:** [Isreal Oyarinde](https://github.com/Primus-Izzy)

Chart types Google Sheets has no native editor for, built two ways: drawn directly
into the spreadsheet as coloured cells, or rendered in the sidebar and exported as
a PNG. Everything is computed from the values in the user's own sheet.

## 1. What is in the add-on today

### Menu (`Chartify`)

| Item | Function | What it does |
| --- | --- | --- |
| Open Chart Builder | `openChartBuilder` | Opens `Sidebar.html` |
| Chart Gallery | `openChartGallery` | Opens `Gallery.html` — saved chart configurations and counters |
| Export Chart | `exportCurrentChart` | Points the user at the sidebar's Export button |
| Settings | `openSettings` | Opens `Settings.html` — display settings and the brand palette editor |
| About | `showAbout` | Version and author |

### Sheet charts, drawn as cells

Apps Script cannot turn a drawing into an image without an outside service, and
Chartify does not send anyone's data to one. These chart types are therefore drawn
**as spreadsheet cells on a generated sheet**: sized rows and columns, cell
background colours, a merged title band and value labels written into the cells.
They are cell-rendered charts, not inserted images. Every chart is written with
batched `setValues` / `setBackgrounds` / `setFontColors` / `setFontWeights` /
`setNumberFormats` calls over the whole block, plus `setColumnWidths` and
`setRowHeights`.

Server entry points: `getCellChartTypes()` lists the types and the data shape each
needs (the sidebar shows that shape next to the picker); `buildCellChart(request)`
draws one.

| Type | Data shape it needs | What gets drawn |
| --- | --- | --- |
| **Funnel** | 2 columns: stage name, stage value. One row per stage, in order. | One centred band per stage, width proportional to the largest stage, across a 40-cell track. Share of the first stage and share of the stage above are computed from the user's values. |
| **Bullet** | 4+ columns: label, actual, target, then one or more qualitative band limits in ascending order. | A shaded qualitative range, the actual drawn along it, the target as one dark cell. The bar takes the palette's positive colour when the actual reaches the target and the negative colour when it does not. Each measure is scaled by its own highest band limit. |
| **Waffle (100 cells)** | 2 columns: category, value (zero or more). Up to 10 categories. | A 10x10 block where every cell is one per cent of the total. Cells are handed out by largest remainder, so they always add to exactly 100. Legend gives value, share and cell count per category. |
| **Box and whisker summary** | One column per series, at least 5 numbers each. Blank cells are skipped, so columns may be uneven. | Minimum, lower quartile, median, upper quartile and maximum per series on a shared scale, with the numbers written beside the drawing. Quartiles are interpolated between the sorted values. |
| **Dumbbell** | 3 columns: label, first value, second value. | The two values as marker cells joined by a connector on one shared scale, with the change coloured by direction. |

Rules that hold for all of them:

* The chart is built only from the range the user picked (typed A1 notation, or the
  current selection when the box is left blank). A range that is empty, the wrong
  width, or holds text where a number is needed is refused with a message naming
  the row and column at fault. Nothing is drawn in that case.
* Every number on the chart is either a value from the sheet or arithmetic over
  those values — shares, cumulative counts, quartiles, a subtraction. There are no
  placeholder series and no filler categories.
* Number formats for the labels are chosen by the user (`General` by default, so
  the source cells' own formatting is what shows). No currency symbol, decimal mark
  or grouping separator is assumed anywhere in the code.
* Drawing onto a sheet that already holds anything is destructive, so it is guarded
  by a YES/NO confirmation naming the sheet and the rows and columns that will be
  cleared (`confirmDestructiveSetup_`). Answering NO leaves the sheet untouched.
* The chart sheet may not be the sheet the data came from.

### Brand palette

Stored per document in document properties, edited in **Settings**.

| Slot | Used for |
| --- | --- |
| `series` (2–6 ordered hex colours) | Stage, category and series colours |
| `accent` | Title band and header row |
| `neutral` | Track background, whiskers, band shades (tinted towards white) |
| `text` | Label text, and the target marker on a bullet chart |
| `positive` / `negative` | Direction: bullet bars against target, waterfall bars, dumbbell change |

* Hex input is validated strictly on the server (`#rgb` or `#rrggbb`, with or
  without the `#`); anything else is rejected naming the slot that caused it.
* Three built-in palettes ship as **starting points** — load one into the editor
  and edit it into the real brand colours.
* **Contrast is computed, not guessed.** For every label Chartify writes on a
  coloured cell it compares the WCAG contrast ratio of the palette's text colour
  and of white against that cell's background, and uses whichever wins
  (`relativeLuminance_`, `contrastRatio_`, `labelColorOn_`). Dark cells therefore
  get light labels. The Settings preview shows the same computation for each
  colour in the palette.
* The palette colours the cell-rendered sheet charts, the charts rendered in the
  sidebar (the "Brand" swatch in Customization, selected by default), and through
  `applyBrandPaletteToSheetCharts(sheetName)` the native Google Sheets charts
  already embedded on a sheet, via `setOption('colors', [...])`.

Server entry points: `getBrandPalette()`, `getBuiltInPalettes()`,
`saveBrandPalette(palette)`, `applyBrandPaletteToSheetCharts(sheetName)`.

### Sidebar charts and image export

The sidebar renders a chart in the browser from the selected range and can export
it. Rendered types: sankey, sunburst, treemap, word cloud, bubble, radar,
waterfall, funnel. Chart.js, D3, d3-sankey and wordcloud2 are loaded from public
CDNs by the sidebar page; that fetch is for library code only — the spreadsheet
data stays between the sheet and the browser.

Export (`exportChartImage`) takes the PNG the sidebar produced, writes it to a
Drive folder named **Chartify Exports** (created on first use, not the Drive root)
and inserts it into the active sheet. No prior "save chart" step is needed: when
the rendered chart has no stored configuration, one is recorded for it.

`Gallery.html` lists the saved chart configurations and the create/export counters
kept by `updateAnalytics`.

## 2. Technical notes

* **Runtime:** Apps Script V8, container-bound to a spreadsheet.
* **Storage:** document properties only — chart configurations, display settings,
  counters, and the brand palette. Nothing leaves the document.
* **Scopes** (`appsscript.json`): `spreadsheets.currentonly` for the sheet,
  `script.container.ui` for the sidebar and dialogs, and `drive` for the exported
  PNG. The cell-rendered charts and the palette add no scope of their own.
* **Sample data:** `getSampleData(chartType)` exists for the sidebar's "Use Sample
  Data" button and is labelled as sample data in the UI. Server code never calls
  it, and it is never written to a sheet.

## 3. Ideas not yet built

* Dashboards combining several charts on one generated sheet.
* More cell-rendered types (marimekko, calendar heat map, slope chart).
* Re-drawing a sheet chart in place when its source data changes.
