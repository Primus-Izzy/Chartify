# Chartify

Chart types Google Sheets has no native editor for: draw them from your data in the sidebar, or
as coloured cells directly in a sheet.

**Author:** [Isreal Oyarinde](https://github.com/Primus-Izzy) ·
Repository: https://github.com/Primus-Izzy/Chartify ·
Website: https://primus-izzy.github.io/Chartify/

## Features

- **Sidebar charts** drawn in your browser from the selected range (first row = headers):
  Sankey, sunburst, treemap, word cloud, bubble, radar, waterfall and funnel.
  - Choose a theme (Modern, Classic, Dark, Minimal), a colour palette (your saved brand palette or
    one of six built-in ones), a title, and whether to show the legend, tooltips, labels and
    animations. Changing an option redraws the chart on screen.
  - Data is checked before drawing: the wrong number of columns, text where a number is needed or
    a negative value where it is not allowed is reported with the row and column. Text is never
    silently read as zero.
  - **Export as image**: PNG or JPEG at Small (400x300), Medium (800x600), Large (1200x900) or
    Extra Large (1600x1200). The image is saved in a **Chartify Exports** folder in your Google
    Drive and placed in the sheet two columns to the right of your data. The chart is scaled to
    fit the size, so a larger size is not sharper for the bar and bubble charts (they are drawn
    at screen size); the Sankey, sunburst and treemap charts are drawn as vectors and stay sharp.
  - **Use Sample Data** previews a chart type with example numbers. Sample data is labelled
    "Sample data" on the chart and is never written to your sheet.
- **Sheet charts**, drawn into a sheet as coloured cells (not as an image) and built only from
  the range you choose: funnel, bullet, waffle (100 cells), box and whisker summary and
  dumbbell. Every number on them is a value from your sheet or simple arithmetic on those values
  (shares, quartiles, differences). A chart is drawn on a sheet you name (default "Chartify
  Chart"); drawing over an existing sheet asks first and never overwrites the data sheet.
- **Brand palette**: series colours, accent, gridline, text, positive and negative colours, saved
  per spreadsheet. Label colours are computed from the contrast with the cell behind them. The
  palette also **restyles the native Google Sheets charts** on a sheet.
- **Chart Gallery**: the images you exported, newest first, with a link to each file in Drive,
  plus counters for sheet charts drawn and images exported.
- **Settings**: default theme, tooltips, animations, export format and export size, and the brand
  palette editor.

## Install

**Google Workspace Marketplace:** coming soon.

### Try it from source

**a) Without any tools**

1. Create a Google Sheets spreadsheet and open **Extensions > Apps Script**.
2. In **Project Settings**, tick **Show "appsscript.json" manifest file in editor**.
3. For each file in [`src/`](src/), create a file with the same name in the editor and paste its
   contents: `Code.gs` (script file), `Sidebar.html`, `Gallery.html`, `Settings.html` (HTML files)
   and replace `appsscript.json`.
4. Save, reload the spreadsheet and open **Extensions > Chartify** (the first run asks you to
   authorize the add-on).

**b) With [clasp](https://github.com/google/clasp)** (turn on the Apps Script API at
https://script.google.com/home/usersettings first)

```bash
npm install
npm run deploy -- login
npm run deploy -- setup
npm run deploy -- push
```

Then, in the Apps Script editor (`npm run deploy -- open`), choose **Deploy > Test deployments >
Install** and open the test spreadsheet.

## Usage

1. Put your data in a sheet with a header row, for example *Stage* and *Count*, and select it.
2. Open **Extensions > Chartify > Open Chart Builder**. The selected range is read when the
   sidebar opens; click **Use Selected Range** to read it again, or type a range such as
   `A1:C10` or `Sales!A1:C10` and click **Load**.
3. Pick a chart type and click **Generate Chart**. The data shape each type needs:

   | Chart | Columns |
   |---|---|
   | Sankey | Source, Target, Value (3 columns) |
   | Sunburst | One or more level columns, then Value |
   | Treemap | Category, Value |
   | Word Cloud | Word, Frequency |
   | Bubble | X, Y, Size, Category |
   | Radar | Series name, then one column per axis |
   | Waterfall | Stage, Change (a final Total bar is added) |
   | Funnel | Stage, Count |

4. Change the theme, palette, title and labels under **Customization**; click **Export as Image**
   to save a PNG or JPEG.
5. For a chart drawn as cells, use **Sheet Charts**: pick a type (the data shape is shown), type
   a range or leave it blank to use your selection, choose the sheet to draw on and a number
   format for the labels, and click **Draw into sheet**.
6. **Extensions > Chartify > Settings** saves your defaults and brand palette, and restyles native
   charts. **Chart Gallery** lists exported images. **Export Chart** opens the Chart Builder,
   where the export button is.

## Permissions

| Scope | Why |
|---|---|
| `https://www.googleapis.com/auth/spreadsheets.currentonly` | Read the range you choose in the spreadsheet where you use Chartify, draw sheet charts, place exported images and restyle its native charts. No other spreadsheet is accessed. |
| `https://www.googleapis.com/auth/script.container.ui` | Show the Chartify menu, sidebar and dialogs inside Google Sheets. |
| `https://www.googleapis.com/auth/drive.file` | Save exported images in a **Chartify Exports** folder that Chartify creates. Chartify can only see files it created itself, never your other Drive files. |

## Privacy

Your spreadsheet data stays in your Google account: it is processed by Google Apps Script and in
your browser. Settings, the brand palette, the list of exported charts and counters are stored in
the spreadsheet's document properties, so they are visible to its editors and deleted with the
spreadsheet. Exported images are files in your Google Drive.

The sidebar loads Chart.js 4.2.1, d3 7.9.0, d3-sankey 0.12.3 and wordcloud2 1.2.2 (library code
only) from `cdn.jsdelivr.net`; your browser requests those files and no spreadsheet data is part
of the requests. If the CDN cannot be reached, the sidebar charts show a message and the sheet
charts (which need no library) keep working. The add-on's server code makes no external network
calls.

## Development

```bash
npm install
npm test          # static checks, runtime smoke tests and unit tests (node:test)
npm run test:ui   # renders the sidebar and dialogs in headless Chromium (needs: npx playwright install chromium)
npm run check     # readable static-check report
```

- `src/`: the add-on (Apps Script server code, the sidebar, Gallery and Settings pages, manifest)
- `test/`: static, smoke and unit tests (`chartify.test.mjs`)
- `test-ui/`: browser tests, including `chartify-flows.test.mjs` with the real chart libraries
- `tools/`: the mock Apps Script runtime and checkers (synced from the shared tooling)
- `specs/`: the original design notes

See [TESTING.md](TESTING.md) for the test report and a manual checklist for real Google Sheets.

## Contributing

Issues and pull requests are welcome on GitHub: https://github.com/Primus-Izzy/Chartify

## License

MIT, see [LICENSE](LICENSE).
