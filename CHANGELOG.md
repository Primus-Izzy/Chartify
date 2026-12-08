# Changelog

## 1.1.0 - 2026-12-08

Compared with the original 1.0.0 release. This version builds on the owner's August 2026 version
(Gallery and Settings dialogs, the missing chart functions, a working export, the brand palette,
the five charts drawn as cells and native chart restyling) and adds the fixes below.

### Fixed

- The sidebar no longer fails to load the selected range: `getSelectedData()` returned `Date`
  objects, which Apps Script delivers to the page as `null`, so any selection containing a date
  left the sidebar without data. Dates now arrive as text in the spreadsheet's time zone.
- Drawing a chart into a sheet no longer fails with "The coordinates of the range are outside the
  dimensions of the sheet": a new sheet has 26 columns and the charts are up to 44 wide, so the
  sheet is widened first. A drawing that fails no longer leaves an empty "Chartify Chart" sheet.
- Text in the data that starts with `=`, `+`, `-` or `@` is written to the chart sheet as text,
  not as a live formula (an `=IMPORTXML(...)` label would otherwise run).
- A range typed without a sheet name (`A1:B7`) means the sheet you are looking at; `Sheet!A1:B7`
  works too.
- The word cloud sized words with `size^2.3`, so anything above a frequency of about 20 produced
  words far larger than the chart. Word size now follows the share of the largest frequency.
- Sankey nodes were all painted with one invalid colour value (an array passed as a fill) and
  its links ignored the palette; nodes and links now use the palette. A loop in the data gives a
  plain explanation instead of a library error.
- Radar charts drew every series in the same colour; each series has its own. Bubble charts sized
  bubbles by the square root of the raw size times five, so a size of 460 became a 107 px bubble;
  bubbles are now scaled to the largest value, and the Category column groups them.
- The waterfall sample ended with a "Closing" row that was a total, not a change, so the chart
  added it again (3080 instead of 1540). The chart now adds a Total bar itself and the sample has
  only changes.
- Switching from a Chart.js chart to a d3 chart left the old canvas on screen, and Export then
  sent the old, destroyed chart. The chart on screen is now cleared when the type or the data
  changes, and Export is disabled until a chart is drawn.
- The sidebar opened with an error and silently swapped in sample data when nothing was selected,
  and a failed range load did the same; it now opens quietly and shows the error, and sample data
  is only used when you click Use Sample Data.
- Theme, Show Tooltips, Show Labels, Title, palette and animation changes only reached some
  charts; they redraw every chart type now. The Theme choice used to do nothing at all.
- The Settings dialog's theme, animations, tooltips, export format and size were saved and never
  used. The sidebar now applies them when it opens, and the sidebar's Export Format and Image Size
  decide what is exported (they were ignored: every export was a small PNG). The SVG and PDF
  options, which were never implemented, are gone.
- The d3 charts were 350 px wide in a 300 px sidebar and scrolled sideways; they size to the
  sidebar. `setWidth(400)` on the sidebar was ignored by Apps Script and is removed.
- Validation read any text as zero (`parseFloat(x) || 0`); it now names the row and column that
  holds text where a number is needed or a negative number where one is not allowed.
- Saved chart ids came from the clock and could repeat; they now come from a UUID. The saved
  list had no limit and would eventually exceed the 9 KB property limit; it keeps the newest 50.
  Saving and the counters are done under the document lock.
- `updateUserSettings` stored whatever the page sent; unknown keys are ignored and values are
  checked. `updateAnalytics` accepted any text as a chart type; unknown types count as "other".
- Dates in the Gallery came from the browser's time zone; they are formatted in the
  spreadsheet's time zone. Error handlers in the dialogs no longer break when an error has no
  message, and the Gallery's Delete button no longer builds an inline `onclick` from an id.
- The Export image was placed on top of cell B2 and its failure (Sheets limits image size)
  would have reported the whole export as failed. It is placed beside the data, and when Sheets
  refuses it the file is still saved in Drive and you are told so.
- "About" claimed there are no external servers; it now says the sidebar loads chart libraries
  from a CDN.

### Added

- Settings: **Restyle native Google Sheets charts** button for the existing
  `applyBrandPaletteToSheetCharts()`, which had no way to be reached.
- Waterfall charts get a final Total bar, and bubble charts group by Category.
- The Gallery shows when each image was exported, its file name and an **Open in Drive** link.
- The sidebar's chart tiles, themes and palette swatches work from the keyboard.
- The sidebar says plainly when a chart library could not be loaded.
- Export format (PNG or JPEG) and size (400x300 to 1600x1200) are honoured.
- Unit tests (`test/chartify.test.mjs`) and browser tests with the real chart libraries
  (`test-ui/chartify-flows.test.mjs`).
- README, TESTING, marketplace listing data and a Marketplace screenshot.

### Changed

- The `drive` scope is replaced by `drive.file`: Chartify only needs the folder and images it
  creates itself.
- The manifest time zone is `Etc/UTC`; every date shown is formatted in the spreadsheet's time
  zone.
- The d3 library is loaded from jsDelivr at the exact version 7.9.0 (it was an unpinned
  `d3js.org` URL). Chart.js 4.2.1, d3-sankey 0.12.3 and wordcloud2 1.2.2 stay pinned.
- **Export Chart** in the menu opens the Chart Builder, where the export button is (it used to
  show a message pointing there).
- Exported charts are saved as `chartify_<type>_<id>.png` or `.jpg`; the Gallery is described as
  a list of exported charts ("Remove" takes an entry off the list, the image in Drive stays).

### Removed

- Sample data and "supported chart" entries for Likert, Marimekko, timeline and Gantt charts:
  the sidebar never drew them.
- The unused `include()` and `getVersion()` helpers and the never-read `autoExport` setting.

## 1.0.0

Original release.
