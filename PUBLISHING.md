# Publishing Chartify on the Google Workspace Marketplace

This guide takes Chartify from this repository to a public listing on the
[Google Workspace Marketplace](https://workspace.google.com/marketplace). Steps 1 to 3 are done once
per Google account; the rest once per add-on. Google's reference:
[Publish an add-on](https://developers.google.com/workspace/add-ons/how-tos/publish-add-on-overview),
[Configure the Marketplace SDK](https://developers.google.com/workspace/marketplace/enable-configure-sdk),
[Create a store listing](https://developers.google.com/workspace/marketplace/create-listing).

**OAuth verification needed:** yes, sensitive-scope verification (free; Google asks for a demo video and it typically takes up to about 10 days).
Check the classification Google shows for each scope on the consent screen's Data Access page; it is authoritative.

## 1. Prepare your computer (once)

1. Install [Node.js](https://nodejs.org) 22 or later and [Git](https://git-scm.com).
2. Turn on the Apps Script API for your Google account: <https://script.google.com/home/usersettings>.
3. In this folder: `npm install`, then `npm run deploy -- login` (opens a browser to sign in).

## 2. Website and domain (once for all add-ons)

The listing needs a homepage, privacy policy, terms of service and support URL. They are already
written for Chartify and served by GitHub Pages:

| Page | URL |
|---|---|
| Homepage | https://primus-izzy.github.io/Chartify/ |
| Privacy policy | https://primus-izzy.github.io/Chartify/privacy.html |
| Terms of service | https://primus-izzy.github.io/Chartify/terms.html |
| Support | https://github.com/Primus-Izzy/Chartify/issues |

They are published from the `Primus-Izzy.github.io` repository (Settings > Pages > Deploy from
branch `main`, folder `/`). For the OAuth consent screen, Google must see that you own the domain:
in [Google Search Console](https://search.google.com/search-console) add the URL-prefix property
`https://primus-izzy.github.io/`, choose *HTML file* verification, and put the downloaded file in `publish/site-extra/` of
the GSheet-Addons repository (the website is rebuilt from that repository each time it is published,
so a file committed straight to `Primus-Izzy.github.io` would be removed). Once the website has been
published again with the file, press Verify. One verification covers all add-ons.

## 3. Create the Apps Script project

```bash
npm run deploy -- setup
npm run deploy -- push
```

`setup` creates a standalone Apps Script project called "Chartify" and writes `.clasp.json`
(keep it; it is ignored by git). To try the add-on before publishing: `npm run deploy -- open`, then
in the Apps Script editor **Deploy > Test deployments > Install**, open any spreadsheet and use
**Extensions > Chartify**.

## 4. Google Cloud project

1. In the [Google Cloud console](https://console.cloud.google.com/projectcreate) create a project
   named `chartify`. Note its **project number** (Dashboard).
   Publishing needs this *standard* project; the default one Apps Script creates cannot be used.
2. In the Apps Script editor: **Project Settings > Google Cloud Platform (GCP) Project > Change
   project**, paste the project number, and confirm.

## 5. OAuth consent screen (Google Auth Platform)

In the Cloud console open **Google Auth Platform** (formerly *OAuth consent screen*):

- **Branding**: App name `Chartify` (50 characters max, must not contain "Google"); user support
  email; app logo `docs/assets/logo-120.png`; app homepage, privacy policy and terms links from the
  table above; authorized domain `primus-izzy.github.io`; developer contact email.
- **Audience**: User type **External**, then **Publish app** so the status is *In production* (an app
  left in *Testing* or set to *Internal* is a common rejection reason).
- **Data access**: add exactly these scopes (the same list as `src/appsscript.json`):

| Scope | What users see | Justification to paste |
|---|---|---|
| `https://www.googleapis.com/auth/spreadsheets.currentonly` | View and manage the spreadsheet you use the add-on in | Reads the range you choose in the spreadsheet where you use Chartify, draws sheet charts on a sheet you name, places exported images in the sheet and restyles its native charts. No other spreadsheet is accessed. |
| `https://www.googleapis.com/auth/script.container.ui` | Display and run third-party web content in prompts and sidebars inside Google applications | Shows the Chartify menu, the Chart Builder sidebar and the Gallery and Settings dialogs inside Google Sheets. |
| `https://www.googleapis.com/auth/drive.file` | See, edit, create, and delete only the specific Google Drive files the add-on uses | Saves the chart images you export in a Chartify Exports folder that Chartify creates in your Google Drive. Chartify can only see files it created itself; it never reads your other Drive files. |

- **Verification**: submit the app for verification. Record a short screen video (unlisted YouTube
  link) that shows installing Chartify, the consent screen with the scopes above, and each feature
  that uses them.
  You can configure the Marketplace listing while verification is pending, but cannot publish until
  it is approved.

## 6. Google Workspace Marketplace SDK

1. **APIs & Services > Library**: enable **Google Workspace Marketplace SDK**.
2. Create a version to publish:
   ```bash
   npm run deploy -- release "Chartify 1.1.0"
   ```
   It prints the **Script ID** and **version number**.
3. Marketplace SDK > **App Configuration**:
   - App visibility: **Public**. This choice is permanent.
   - Installation settings: Individual + Admin install.
   - App integration: **Google Workspace add-on > Editor add-on > Sheets add-on**: enter the Script
     ID and the version number.
   - OAuth scopes: the same scopes as in step 5.
   - Developer information: name, website `https://primus-izzy.github.io/Chartify/`, email.
4. Marketplace SDK > **Store Listing**:

| Field | Value |
|---|---|
| App name | Chartify |
| Short description (200 characters max) | Draw Sankey, sunburst, treemap, word cloud, bubble, radar, waterfall and funnel charts from your data, plus bullet, waffle, box and dumbbell charts drawn as coloured cells in your sheet. |
| Detailed description | the `description` text in `marketplace.json` (copy below) |
| Category | Office applications |
| Application icon 128x128 | `docs/assets/icon-128.png` |
| Application icon 32x32 | `docs/assets/icon-32.png` |
| Card banner 220x140 | `docs/assets/banner-220x140.png` |
| Screenshots (1280x800) | `docs/assets/screenshot-1.png`; add real screenshots from your own spreadsheets too |
| Terms of service URL | https://primus-izzy.github.io/Chartify/terms.html |
| Privacy policy URL | https://primus-izzy.github.io/Chartify/privacy.html |
| Support URL | https://github.com/Primus-Izzy/Chartify/issues |

Detailed description to paste:

```text
Chartify adds chart types that the Google Sheets chart editor does not offer. Select a range with a header row, pick a chart type in the sidebar and see it drawn right away: Sankey, sunburst, treemap, word cloud, bubble, radar, waterfall and funnel charts. Choose a theme and a colour palette, give the chart a title, and export it as a PNG or JPEG image at the size you pick. The image is saved in a Chartify Exports folder in your Google Drive and placed in your sheet beside the data.

Five more chart types are drawn directly into a sheet as coloured cells, without any image and without sending your data anywhere: funnel, bullet, waffle (100 cells), box and whisker summary and dumbbell. They are built only from the range you choose, every number on them is a value from your sheet or simple arithmetic on those values (shares, quartiles, differences), and the add-on tells you which row and column is wrong when the data does not fit the chart.

Save a brand palette once (series colours, accent, gridline, text, positive and negative colours) and Chartify uses it for every chart it draws. Label colours are chosen automatically from the contrast with the cell behind them, and one click restyles the native Google Sheets charts on a sheet with the same colours.

The Chart Gallery lists the images you exported with a link to each file in Drive, and Settings keeps your default theme, tooltips, animations, export format and export size. Your spreadsheet data stays in your Google account. The sidebar only downloads chart library code (Chart.js, d3, d3-sankey and wordcloud2) from the public jsDelivr CDN.

Features:
- Eight sidebar charts: Sankey, sunburst, treemap, word cloud, bubble, radar, waterfall and funnel
- Five charts drawn into a sheet as coloured cells: funnel, bullet, waffle, box and whisker, dumbbell
- Four themes, seven colour palettes and a saved brand palette with automatic label contrast
- Export as PNG or JPEG at four sizes to a Chartify Exports folder in Drive, placed beside your data
- Restyle native Google Sheets charts with your brand palette
- Clear messages that name the row and column when data does not fit a chart
- Chart Gallery with links to exported images, and saved display settings

How to use:
1. Select a range with a header row, for example A1:C10, then open Extensions > Chartify > Open Chart Builder.
2. Click Use Selected Range (or type a range and click Load), then choose a chart type and click Generate Chart.
3. Change the theme, palette, title and labels; the chart redraws as you change them.
4. Click Export as Image to save a PNG or JPEG in the Chartify Exports folder of your Drive and place it in your sheet.
5. To draw a chart as coloured cells, use the Sheet Charts section: pick a type, type or select the data range, and click Draw into sheet.
6. Open Extensions > Chartify > Settings to set your defaults and save a brand palette, and Chart Gallery to open your exported images.

Chartify is free and open source: https://github.com/Primus-Izzy/Chartify
```

5. Press **Publish**. Google reviews the listing (and the OAuth verification if needed) and emails
   you the result.

## 7. Releasing updates

```bash
npm test && npm run test:ui
npm run deploy -- release "What changed"
```

Then change the version number on the Marketplace SDK **App Configuration** page and save. Do not
create a new *deployment* for updates; editor add-ons are published by version number.
