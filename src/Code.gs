/**
 * Chartify - Advanced Interactive Charts for Google Sheets
 * Author: Isreal Oyarinde
 *
 * A Google Sheets add-on that provides advanced, interactive charts
 * not available in the native chart editor.
 */

// Global constants
const CHARTIFY_VERSION = '1.1.0';
const DEFAULT_THEME = 'modern';

// Chart types the sidebar renders in the browser (the cell-drawn types are listed
// by getCellChartTypes below).
const CHARTIFY_CHART_TYPES = ['sankey', 'sunburst', 'treemap', 'wordcloud', 'bubble', 'radar', 'waterfall', 'funnel'];
const CHARTIFY_THEMES = ['modern', 'classic', 'dark', 'minimal'];
const CHARTIFY_IMAGE_SIZES = ['small', 'medium', 'large', 'xlarge'];
const CHARTIFY_EXPORT_FORMATS = ['png', 'jpeg'];
const CHARTIFY_MAX_DATA_ROWS = 5000;
const CHARTIFY_MAX_SAVED_CHARTS = 50;
const CHARTIFY_MAX_IMAGE_CHARS = 14000000;

/**
 * Creates the menu when the spreadsheet is opened.
 * Runs in AuthMode.NONE right after installation, so it only builds the menu.
 */
function onOpen(e) {
  try {
    const ui = SpreadsheetApp.getUi();
    ui.createAddonMenu()
      .addItem('Open Chart Builder', 'openChartBuilder')
      .addItem('Chart Gallery', 'openChartGallery')
      .addSeparator()
      .addItem('Export Chart', 'exportCurrentChart')
      .addItem('Settings', 'openSettings')
      .addSeparator()
      .addItem('About', 'showAbout')
      .addToUi();
  } catch (error) {
    console.error('Error creating menu:', error);
  }
}

/**
 * Opens the main chart builder sidebar (Apps Script sidebars are always 300 px wide)
 */
function openChartBuilder() {
  try {
    const html = HtmlService.createHtmlOutputFromFile('Sidebar')
      .setTitle('Chartify - Chart Builder');
    SpreadsheetApp.getUi().showSidebar(html);
  } catch (error) {
    console.error('Error opening chart builder:', error);
    SpreadsheetApp.getUi().alert('Error opening chart builder. Please try again.');
  }
}

/**
 * Opens the chart gallery modal
 */
function openChartGallery() {
  try {
    const html = HtmlService.createHtmlOutputFromFile('Gallery')
      .setTitle('Chart Gallery')
      .setWidth(800)
      .setHeight(600);
    SpreadsheetApp.getUi().showModalDialog(html, 'Chart Gallery');
  } catch (error) {
    console.error('Error opening chart gallery:', error);
    SpreadsheetApp.getUi().alert('Error opening chart gallery. Please try again.');
  }
}

/**
 * Opens the settings dialog
 */
function openSettings() {
  try {
    const html = HtmlService.createHtmlOutputFromFile('Settings')
      .setTitle('Chartify Settings')
      .setWidth(520)
      .setHeight(640);
    SpreadsheetApp.getUi().showModalDialog(html, 'Settings');
  } catch (error) {
    console.error('Error opening settings:', error);
    SpreadsheetApp.getUi().alert('Error opening settings. Please try again.');
  }
}

/**
 * Runs fn while holding the document lock, so two people using the add-on in the
 * same spreadsheet cannot overwrite each other's saved list or counters.
 */
function withDocumentLock_(fn) {
  const lock = LockService.getDocumentLock();
  lock.waitLock(10000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** The spreadsheet's own time zone, which is what the user sees in the sheet. */
function spreadsheetTimeZone_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone() || 'Etc/UTC';
}

/** Formats an ISO timestamp in the spreadsheet's time zone; '' when it is not a date. */
function formatTimestamp_(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (isNaN(date.getTime())) return '';
  return Utilities.formatDate(date, spreadsheetTimeZone_(), 'yyyy-MM-dd HH:mm');
}

/**
 * Turns one cell value into something google.script.run can deliver. A Date
 * would arrive in the sidebar as null, so dates become text in the
 * spreadsheet's time zone (date only when there is no time of day).
 */
function plainValue_(value, timeZone) {
  if (Object.prototype.toString.call(value) === '[object Date]') {
    if (isNaN(value.getTime())) return '';
    const withTime = Utilities.formatDate(value, timeZone, 'yyyy-MM-dd HH:mm:ss');
    return withTime.slice(11) === '00:00:00' ? withTime.slice(0, 10) : withTime.slice(0, 16);
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  return value === null || value === undefined ? '' : String(value);
}

/**
 * Reads a range into plain headers and rows for the sidebar. The first row is
 * the header row.
 */
function readChartData_(range, label) {
  const values = range.getValues();
  const numRows = values.length;
  const numCols = values[0].length;

  if (numRows < 2 || numCols < 2) {
    throw new Error('Please select at least 2 rows and 2 columns of data (a header row plus data).');
  }
  if (numRows - 1 > CHARTIFY_MAX_DATA_ROWS) {
    throw new Error('That range has ' + (numRows - 1) + ' data rows. Chartify charts at most ' +
      CHARTIFY_MAX_DATA_ROWS + ' rows at a time; select a smaller range.');
  }

  const timeZone = spreadsheetTimeZone_();
  const plain = values.map(function (row) {
    return row.map(function (cell) { return plainValue_(cell, timeZone); });
  });

  const firstColumn = range.getColumn();
  const headers = plain[0].map(function (cell, index) {
    const text = String(cell).trim();
    return text || 'Column ' + columnLetter_(firstColumn + index);
  });

  return {
    success: true,
    headers: headers,
    data: plain.slice(1),
    rangeInfo: {
      sheet: range.getSheet().getName(),
      range: label,
      numRows: numRows,
      numCols: numCols
    }
  };
}

/**
 * Gets data from the selected range for chart creation
 */
function getSelectedData() {
  try {
    const range = SpreadsheetApp.getActiveRange();

    if (!range) {
      throw new Error('No data selected. Please select a range of data first.');
    }

    return readChartData_(range, range.getA1Notation());
  } catch (error) {
    console.error('Error getting selected data:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Gets data from a specific range notation, such as A1:D10 or Data!A1:D10
 */
function getDataFromRange(rangeNotation) {
  try {
    const source = resolveSourceRange_(rangeNotation);
    if (!source.success) {
      return source;
    }
    if (!String(rangeNotation == null ? '' : rangeNotation).trim()) {
      return { success: false, error: 'Please enter a valid range (e.g., A1:D10).' };
    }

    return readChartData_(source.range, source.range.getA1Notation());
  } catch (error) {
    console.error('Error getting data from range:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Keeps only the chart options Chartify understands, so a saved configuration
 * stays small and cannot carry arbitrary client data.
 */
function sanitizeChartOptions_(options) {
  const input = options && typeof options === 'object' ? options : {};
  const out = {};
  out.theme = CHARTIFY_THEMES.indexOf(input.theme) >= 0 ? input.theme : DEFAULT_THEME;
  out.color = String(input.color == null ? 'brand' : input.color).slice(0, 20);
  out.title = String(input.title == null ? '' : input.title).slice(0, 120);
  ['showLegend', 'showTooltips', 'enableAnimations', 'showLabels'].forEach(function (key) {
    out[key] = input[key] !== false;
  });
  return out;
}

/**
 * Creates a chart configuration
 */
function createChartConfig(chartType, chartOptions) {
  try {
    if (CHARTIFY_CHART_TYPES.indexOf(chartType) < 0) {
      throw new Error(`Unsupported chart type: ${chartType}`);
    }

    // Guard first, then read: chartOptions is optional.
    const options = sanitizeChartOptions_(chartOptions);
    const chartId = 'chart_' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);

    const config = {
      id: chartId,
      type: chartType,
      options: options,
      theme: options.theme,
      created: new Date().toISOString(),
      version: CHARTIFY_VERSION
    };

    saveChartConfig(chartId, config);

    return {
      success: true,
      chartId: chartId,
      config: config
    };

  } catch (error) {
    console.error('Error creating chart config:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Saves chart configuration to PropertiesService. The list keeps the newest
 * CHARTIFY_MAX_SAVED_CHARTS entries: document properties have a size limit, and
 * the oldest configurations are dropped to stay within it.
 */
function saveChartConfig(chartId, config) {
  try {
    withDocumentLock_(function () {
      const properties = PropertiesService.getDocumentProperties();
      properties.setProperty(`chartify_config_${chartId}`, JSON.stringify(config));

      const chartListKey = 'chartify_chart_list';
      let chartList = [];

      try {
        const existingList = properties.getProperty(chartListKey);
        if (existingList) {
          chartList = JSON.parse(existingList);
        }
      } catch (e) {
        console.warn('Could not parse existing chart list, creating new one');
      }

      if (chartList.indexOf(chartId) < 0) {
        chartList.push(chartId);
      }
      while (chartList.length > CHARTIFY_MAX_SAVED_CHARTS) {
        properties.deleteProperty(`chartify_config_${chartList.shift()}`);
      }
      properties.setProperty(chartListKey, JSON.stringify(chartList));
    });

    return true;
  } catch (error) {
    console.error('Error saving chart config:', error);
    throw new Error('Failed to save chart configuration');
  }
}

/**
 * Gets chart configuration by ID
 */
function getChartConfig(chartId) {
  try {
    const properties = PropertiesService.getDocumentProperties();
    const configStr = properties.getProperty(`chartify_config_${chartId}`);

    if (!configStr) {
      throw new Error(`Chart configuration not found for ID: ${chartId}`);
    }

    return JSON.parse(configStr);
  } catch (error) {
    console.error('Error getting chart config:', error);
    return null;
  }
}

/** Only Google Drive links are handed to the gallery as clickable links. */
function safeDriveUrl_(url) {
  const text = String(url == null ? '' : url);
  return /^https:\/\/(drive|docs)\.google\.com\//.test(text) ? text : '';
}

/**
 * Gets all saved charts: the charts exported from the sidebar, newest first.
 */
function getAllCharts() {
  try {
    const properties = PropertiesService.getDocumentProperties();
    const chartListKey = 'chartify_chart_list';
    const chartListStr = properties.getProperty(chartListKey);

    if (!chartListStr) {
      return [];
    }

    const chartList = JSON.parse(chartListStr);
    const charts = [];

    for (const chartId of chartList) {
      const config = getChartConfig(chartId);
      if (config) {
        charts.push({
          id: chartId,
          type: config.type,
          created: config.created,
          createdText: formatTimestamp_(config.created),
          theme: config.theme,
          fileName: config.fileName || '',
          fileUrl: safeDriveUrl_(config.fileUrl)
        });
      }
    }

    return charts.reverse();
  } catch (error) {
    console.error('Error getting all charts:', error);
    return [];
  }
}

/**
 * Deletes a chart configuration (the exported image in Drive is not touched)
 */
function deleteChart(chartId) {
  try {
    withDocumentLock_(function () {
      const properties = PropertiesService.getDocumentProperties();

      properties.deleteProperty(`chartify_config_${chartId}`);

      const chartListKey = 'chartify_chart_list';
      const chartListStr = properties.getProperty(chartListKey);

      if (chartListStr) {
        let chartList = JSON.parse(chartListStr);
        chartList = chartList.filter(id => id !== chartId);
        properties.setProperty(chartListKey, JSON.stringify(chartList));
      }
    });

    return { success: true };
  } catch (error) {
    console.error('Error deleting chart:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Returns (creating if needed) the Drive folder used for exported chart images,
 * so PNGs no longer pile up loose in the Drive root. With the drive.file scope
 * this finds only a folder Chartify itself created.
 */
function getChartifyFolder() {
  const folderName = 'Chartify Exports';
  const existing = DriveApp.getFoldersByName(folderName);
  return existing.hasNext() ? existing.next() : DriveApp.createFolder(folderName);
}

/**
 * Exports a rendered chart image to Drive and places it in the sheet.
 *
 * Charts are rendered client-side in the sidebar and often have no stored config
 * yet. Requiring one made every export fail with "Chart configuration not found",
 * so a config is now created for the chart being exported when none exists.
 *
 * @param {string} chartId - Saved chart ID, or falsy for the chart currently rendered
 * @param {string} imageData - PNG or JPEG data URL from the sidebar
 * @param {Object} meta - { chartType, options } describing the rendered chart
 * @return {Object} Result object
 */
function exportChartImage(chartId, imageData, meta) {
  try {
    const text = String(imageData == null ? '' : imageData);
    if (!text) {
      throw new Error('No chart image was supplied to export.');
    }
    const match = /^data:image\/(png|jpeg);base64,/.exec(text);
    if (!match) {
      throw new Error('The chart image must be a PNG or JPEG.');
    }
    if (text.length > CHARTIFY_MAX_IMAGE_CHARS) {
      throw new Error('The chart image is too large to export. Choose a smaller image size in Settings.');
    }

    const info = meta || {};
    let config = chartId ? getChartConfig(chartId) : null;

    if (!config) {
      const created = createChartConfig(info.chartType, info.options || {});
      if (!created.success) {
        throw new Error(created.error);
      }
      config = created.config;
      chartId = created.chartId;
    }

    const extension = match[1] === 'jpeg' ? 'jpg' : 'png';
    const base64Data = text.slice(match[0].length);
    const blob = Utilities.newBlob(
      Utilities.base64Decode(base64Data),
      'image/' + match[1],
      `chartify_${config.type}_${chartId}.${extension}`
    );

    // Save to Google Drive, inside the Chartify folder
    const file = getChartifyFolder().createFile(blob);

    // Record the file with the saved chart so the gallery can link to it.
    config.fileName = file.getName();
    config.fileUrl = file.getUrl();
    saveChartConfig(chartId, config);
    updateAnalytics('export_chart', config.type);

    // Place the image beside the data, not on top of it. Sheets limits the size of an
    // inserted image, so a failure here still leaves the exported file in Drive.
    let inserted = false;
    let insertNote = '';
    try {
      const sheet = SpreadsheetApp.getActiveSheet();
      sheet.insertImage(blob, Math.max(2, sheet.getLastColumn() + 2), 1);
      inserted = true;
    } catch (insertError) {
      insertNote = 'The image could not be placed in the sheet (' + insertError.message + '). It is saved in Drive.';
    }

    return {
      success: true,
      chartId: chartId,
      fileId: file.getId(),
      fileName: file.getName(),
      fileUrl: file.getUrl(),
      inserted: inserted,
      insertNote: insertNote
    };

  } catch (error) {
    console.error('Error exporting chart image:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/** The settings Chartify keeps, with their defaults. */
function defaultSettings_() {
  return {
    theme: DEFAULT_THEME,
    animations: true,
    tooltips: true,
    exportFormat: 'png',
    chartSize: 'medium'
  };
}

/**
 * Gets user settings
 */
function getUserSettings() {
  try {
    const defaults = defaultSettings_();
    const settingsStr = PropertiesService.getDocumentProperties().getProperty('chartify_user_settings');
    if (!settingsStr) {
      return defaults;
    }

    const stored = JSON.parse(settingsStr);
    const settings = {};
    Object.keys(defaults).forEach(function (key) {
      settings[key] = stored[key] === undefined ? defaults[key] : stored[key];
    });
    return settings;
  } catch (error) {
    console.error('Error getting user settings:', error);
    return defaultSettings_();
  }
}

/**
 * Updates user settings. Unknown settings are ignored and a value outside the
 * allowed choices is refused.
 */
function updateUserSettings(newSettings) {
  try {
    const incoming = newSettings && typeof newSettings === 'object' ? newSettings : {};
    const updated = getUserSettings();

    if (incoming.theme !== undefined) {
      if (CHARTIFY_THEMES.indexOf(incoming.theme) < 0) throw new Error('Choose one of the listed themes.');
      updated.theme = incoming.theme;
    }
    if (incoming.chartSize !== undefined) {
      if (CHARTIFY_IMAGE_SIZES.indexOf(incoming.chartSize) < 0) throw new Error('Choose one of the listed image sizes.');
      updated.chartSize = incoming.chartSize;
    }
    if (incoming.exportFormat !== undefined) {
      if (CHARTIFY_EXPORT_FORMATS.indexOf(incoming.exportFormat) < 0) throw new Error('Choose PNG or JPEG as the export format.');
      updated.exportFormat = incoming.exportFormat;
    }
    if (incoming.animations !== undefined) updated.animations = incoming.animations !== false;
    if (incoming.tooltips !== undefined) updated.tooltips = incoming.tooltips !== false;

    PropertiesService.getDocumentProperties().setProperty('chartify_user_settings', JSON.stringify(updated));

    return { success: true, settings: updated };
  } catch (error) {
    console.error('Error updating user settings:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Gets chart analytics data: how many charts were drawn and exported in this
 * spreadsheet. The counters stay in the document's properties.
 */
function getChartAnalytics() {
  const empty = { totalCharts: 0, chartTypes: {}, exportsCount: 0, lastUsed: null, lastUsedText: '' };
  try {
    const analyticsStr = PropertiesService.getDocumentProperties().getProperty('chartify_analytics');
    if (!analyticsStr) {
      return empty;
    }

    const analytics = JSON.parse(analyticsStr);
    analytics.lastUsedText = formatTimestamp_(analytics.lastUsed);
    return analytics;
  } catch (error) {
    console.error('Error getting chart analytics:', error);
    return empty;
  }
}

/**
 * Updates analytics when a chart is drawn into a sheet or exported
 */
function updateAnalytics(action, chartType) {
  try {
    const known = CHARTIFY_CHART_TYPES.concat(getCellChartTypes().types.map(function (t) { return t.id; }));
    if (action !== 'create_chart' && action !== 'export_chart') {
      return null;
    }
    const type = known.indexOf(chartType) >= 0 ? chartType : 'other';

    return withDocumentLock_(function () {
      const properties = PropertiesService.getDocumentProperties();
      const analytics = getChartAnalytics();
      delete analytics.lastUsedText;

      const now = new Date().toISOString();

      if (action === 'create_chart') {
        analytics.totalCharts = (analytics.totalCharts || 0) + 1;
        analytics.chartTypes = analytics.chartTypes || {};
        analytics.chartTypes[type] = (analytics.chartTypes[type] || 0) + 1;
      } else {
        analytics.exportsCount = (analytics.exportsCount || 0) + 1;
      }
      analytics.lastUsed = now;

      properties.setProperty('chartify_analytics', JSON.stringify(analytics));
      return analytics;
    });
  } catch (error) {
    console.error('Error updating analytics:', error);
    return null;
  }
}

/**
 * Checks that the loaded data fits the chart type: enough columns, and numbers
 * where the chart needs them. Text is never silently read as zero.
 * @param {string} chartType - One of CHARTIFY_CHART_TYPES
 * @param {Object} data - { headers, data } as returned by getSelectedData
 */
function validateDataForChart(chartType, data) {
  try {
    if (CHARTIFY_CHART_TYPES.indexOf(chartType) < 0) {
      return { isValid: false, error: 'Unsupported chart type: ' + shortText_(chartType) };
    }
    if (!data || !Array.isArray(data.headers) || !Array.isArray(data.data)) {
      return { isValid: false, error: 'Invalid data structure' };
    }

    const numCols = data.headers.length;
    const rows = data.data;
    const rules = {
      sankey: { minCols: 3, text: 'Sankey diagrams require at least 3 columns (Source, Target, Value)', numeric: [2], nonNegative: true },
      sunburst: { minCols: 2, text: 'Sunburst charts require at least 2 columns (one or more levels, then Value)', numeric: [numCols - 1], nonNegative: true },
      treemap: { minCols: 2, text: 'Treemap charts require at least 2 columns (Category, Value)', numeric: [1], nonNegative: true },
      wordcloud: { minCols: 2, text: 'Word clouds require at least 2 columns (Word, Frequency)', numeric: [1], nonNegative: true },
      bubble: { minCols: 4, text: 'Bubble charts require at least 4 columns (X, Y, Size, Category)', numeric: [0, 1, 2], nonNegative: false },
      radar: { minCols: 2, text: 'Radar charts require at least 2 columns (Series name, then one column per axis)', numeric: [], numericFrom: 1, nonNegative: false },
      waterfall: { minCols: 2, text: 'Waterfall charts require 2 columns (Stage, Change)', numeric: [1], nonNegative: false },
      funnel: { minCols: 2, text: 'Funnel charts require 2 columns (Stage, Count)', numeric: [1], nonNegative: true }
    };
    const rule = rules[chartType];
    const messages = [];

    if (numCols < rule.minCols) messages.push(rule.text);
    if (rows.length < 1) messages.push('At least one row of data is required');

    if (!messages.length) {
      const numericColumns = rule.numeric.slice();
      if (rule.numericFrom) {
        for (let c = rule.numericFrom; c < numCols; c++) numericColumns.push(c);
      }

      outer:
      for (let r = 0; r < rows.length; r++) {
        for (let n = 0; n < numericColumns.length; n++) {
          const c = numericColumns[n];
          const parsed = toNumber_(rows[r][c]);
          if (!parsed.ok) {
            messages.push('Row ' + (r + 2) + ' of the selected range has "' + shortText_(rows[r][c]) +
              '" in column ' + (c + 1) + ' (' + shortText_(data.headers[c]) + ') where a number is needed.');
            break outer;
          }
          if (rule.nonNegative && parsed.value < 0) {
            messages.push('Row ' + (r + 2) + ' of the selected range has ' + parsed.value + ' in column ' +
              (c + 1) + ' (' + shortText_(data.headers[c]) + '). A ' + chartType + ' chart cannot show negative values.');
            break outer;
          }
        }
      }
    }

    return { isValid: messages.length === 0, messages: messages, error: messages.join(' ') };
  } catch (error) {
    console.error('Error validating data:', error);
    return { isValid: false, error: error.message };
  }
}

/**
 * Demonstration data for the "Use Sample Data" button, shaped to satisfy each
 * chart type's column requirements. This is clearly labelled as sample data in
 * the sidebar and is never written to the user's sheet or mixed with their own
 * data — it exists so a chart type can be previewed before wiring up a range.
 * @param {string} chartType - One of the sidebar chart types
 * @return {Object} { headers: string[], data: Array[] }
 */
function getSampleData(chartType) {
  const samples = {
    sankey: {
      headers: ['Source', 'Target', 'Value'],
      data: [
        ['Website', 'Sign-ups', 420], ['Website', 'Bounced', 780],
        ['Referral', 'Sign-ups', 160], ['Sign-ups', 'Paid', 95],
        ['Sign-ups', 'Churned', 65]
      ]
    },
    sunburst: {
      headers: ['Category', 'Value'],
      data: [['Hardware', 320], ['Software', 480], ['Services', 210], ['Support', 140]]
    },
    treemap: {
      headers: ['Category', 'Value'],
      data: [['Lagos', 540], ['Abuja', 310], ['Kano', 180], ['Ibadan', 150], ['Port Harcourt', 120]]
    },
    wordcloud: {
      headers: ['Word', 'Frequency'],
      data: [['delivery', 48], ['support', 36], ['pricing', 29], ['quality', 24], ['speed', 18], ['refund', 11]]
    },
    bubble: {
      headers: ['X', 'Y', 'Size', 'Category'],
      data: [
        [12, 40, 320, 'North'], [26, 32, 180, 'South'],
        [38, 55, 460, 'East'], [45, 21, 140, 'West']
      ]
    },
    // Each row is a change from the running total; the sidebar adds the final total bar.
    waterfall: {
      headers: ['Stage', 'Change'],
      data: [
        ['Opening', 1200], ['New sales', 480], ['Upsell', 160],
        ['Churn', -240], ['Refunds', -60]
      ]
    },
    funnel: {
      headers: ['Stage', 'Count'],
      data: [['Visitors', 12000], ['Sign-ups', 2400], ['Trials', 900], ['Paid', 310], ['Renewed', 180]]
    },
    radar: {
      headers: ['Attribute', 'Product A', 'Product B'],
      data: [
        ['Speed', 8, 6], ['Price', 6, 9], ['Support', 9, 5],
        ['Features', 7, 8], ['Reliability', 9, 7]
      ]
    }
  };

  const sample = samples[chartType];
  if (!sample) {
    throw new Error(`No sample data available for chart type: ${chartType}`);
  }
  return sample;
}

/**
 * Shows about dialog
 */
function showAbout() {
  const ui = SpreadsheetApp.getUi();
  ui.alert(
    'About Chartify',
    `Chartify v${CHARTIFY_VERSION}\n\n` +
    'Chart types Google Sheets has no native editor for.\n' +
    'Created by Isreal Oyarinde\n\n' +
    'Features:\n' +
    '• Sidebar charts: Sankey, Sunburst, Treemap, Word Cloud, Bubble, Radar, Waterfall, Funnel\n' +
    '• Sheet charts drawn as coloured cells: Funnel, Bullet, Waffle, Box and whisker, Dumbbell\n' +
    '• Brand palette, themes and image export to Google Drive\n' +
    '• Your data stays in your Google account. The sidebar only loads chart library code from public CDNs.',
    ui.ButtonSet.OK
  );
}

/**
 * Export Chart menu item: the export button lives in the Chart Builder, so this
 * opens it.
 */
function exportCurrentChart() {
  openChartBuilder();
}

/* ==========================================================================
 * Brand palette
 *
 * A palette is stored per document (document properties) and is applied to
 * every chart Chartify draws: the cell-rendered sheet charts below, and any
 * native Google Sheets chart the user asks Chartify to restyle.
 * ========================================================================== */

const CHARTIFY_PALETTE_KEY = 'chartify_brand_palette';
const CHARTIFY_TRACK_CELLS = 40;
const CHARTIFY_MIN_SERIES_COLORS = 2;
const CHARTIFY_MAX_SERIES_COLORS = 6;
const CHARTIFY_DEFAULT_CHART_SHEET = 'Chartify Chart';

/**
 * Palettes shipped with the add-on. They are starting points: the user loads
 * one into the palette editor and edits it into their own brand colours.
 */
function getBuiltInPalettes() {
  return {
    success: true,
    palettes: [
      {
        id: 'chartify-classic',
        name: 'Chartify Classic (starting point)',
        series: ['#1a73e8', '#12b5cb', '#7cb342', '#f9ab00', '#e8710a', '#a142f4'],
        accent: '#174ea6',
        neutral: '#9aa0a6',
        text: '#202124',
        positive: '#188038',
        negative: '#c5221f'
      },
      {
        id: 'ink-amber',
        name: 'Ink and Amber (starting point)',
        series: ['#0f2b46', '#26547c', '#5c8db8', '#f2a541', '#e07a3f', '#8c4b3c'],
        accent: '#f2a541',
        neutral: '#8d99ae',
        text: '#0f2b46',
        positive: '#2a9d8f',
        negative: '#c4553e'
      },
      {
        id: 'high-contrast',
        name: 'High Contrast (starting point)',
        series: ['#000000', '#0057b8', '#008a5e', '#b31212', '#6b3fa0', '#7a5c00'],
        accent: '#0057b8',
        neutral: '#767676',
        text: '#111111',
        positive: '#008a5e',
        negative: '#b31212'
      }
    ]
  };
}

/**
 * Returns the palette in force for this document. When nothing has been saved
 * the first built-in starting point is returned, flagged as not customised.
 */
function getBrandPalette() {
  try {
    const stored = PropertiesService.getDocumentProperties().getProperty(CHARTIFY_PALETTE_KEY);
    const fallback = getBuiltInPalettes().palettes[0];

    if (!stored) {
      return { success: true, palette: fallback, isCustom: false };
    }

    const checked = validatePalette_(JSON.parse(stored));
    if (!checked.ok) {
      return {
        success: true,
        palette: fallback,
        isCustom: false,
        warning: 'The saved palette could not be read (' + checked.error +
          '). The built-in starting palette is being used until you save a valid one.'
      };
    }

    return { success: true, palette: checked.palette, isCustom: true };
  } catch (error) {
    console.error('Error reading brand palette:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Validates and stores a palette for this document.
 * @param {Object} palette - { name, series[], accent, neutral, text, positive, negative }
 */
function saveBrandPalette(palette) {
  try {
    const checked = validatePalette_(palette);
    if (!checked.ok) {
      return { success: false, error: checked.error };
    }

    PropertiesService.getDocumentProperties()
      .setProperty(CHARTIFY_PALETTE_KEY, JSON.stringify(checked.palette));

    return {
      success: true,
      palette: checked.palette,
      message: 'Palette "' + checked.palette.name + '" saved for this spreadsheet.'
    };
  } catch (error) {
    console.error('Error saving brand palette:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Restyles the native Google Sheets charts already embedded on a sheet so they
 * use the saved palette's series colours. Chartify's own sheet charts are
 * drawn from the palette directly; this covers charts built with the native
 * chart editor that live in the same document.
 * @param {string} sheetName - Sheet holding the charts, or blank for the active sheet
 */
function applyBrandPaletteToSheetCharts(sheetName) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const wanted = String(sheetName == null ? '' : sheetName).trim();
    const sheet = wanted ? ss.getSheetByName(wanted) : SpreadsheetApp.getActiveSheet();

    if (!sheet) {
      return { success: false, error: 'There is no sheet named "' + wanted + '" in this spreadsheet.' };
    }

    const charts = sheet.getCharts();
    if (!charts.length) {
      return {
        success: false,
        error: 'The sheet "' + sheet.getName() + '" holds no native Google Sheets charts, so there was nothing to restyle.'
      };
    }

    const palette = activePalette_();
    let updated = 0;
    for (let i = 0; i < charts.length; i++) {
      const restyled = charts[i].modify().setOption('colors', palette.series).build();
      sheet.updateChart(restyled);
      updated++;
    }

    return {
      success: true,
      updated: updated,
      sheetName: sheet.getName(),
      message: 'Applied the "' + palette.name + '" series colours to ' + updated +
        ' native chart' + (updated === 1 ? '' : 's') + ' on "' + sheet.getName() + '".'
    };
  } catch (error) {
    console.error('Error applying palette to native charts:', error);
    return { success: false, error: error.message };
  }
}

/**
 * The palette every renderer uses. Never throws: falls back to the first
 * built-in starting point.
 */
function activePalette_() {
  const result = getBrandPalette();
  if (result && result.success && result.palette) return result.palette;
  return getBuiltInPalettes().palettes[0];
}

/**
 * Strict palette validation. Anything that is not a hex colour is rejected
 * with the slot that caused it.
 */
function validatePalette_(input) {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'No palette was supplied.' };
  }

  const name = String(input.name == null ? '' : input.name).trim();
  if (!name) return { ok: false, error: 'Give the palette a name.' };
  if (name.length > 60) return { ok: false, error: 'The palette name must be 60 characters or fewer.' };

  const rawSeries = Array.isArray(input.series) ? input.series : [];
  const series = [];
  for (let i = 0; i < rawSeries.length; i++) {
    const raw = rawSeries[i];
    if (raw === null || raw === undefined || String(raw).trim() === '') continue;
    const hex = normalizeHex_(raw);
    if (!hex) {
      return {
        ok: false,
        error: 'Series colour ' + (i + 1) + ' is not a colour: "' + shortText_(raw) +
          '". Use a hex colour such as #1a73e8.'
      };
    }
    series.push(hex);
  }

  if (series.length < CHARTIFY_MIN_SERIES_COLORS) {
    return { ok: false, error: 'A palette needs at least ' + CHARTIFY_MIN_SERIES_COLORS + ' series colours.' };
  }
  if (series.length > CHARTIFY_MAX_SERIES_COLORS) {
    return { ok: false, error: 'A palette holds at most ' + CHARTIFY_MAX_SERIES_COLORS + ' series colours.' };
  }

  const slots = [
    ['accent', 'Accent / highlight'],
    ['neutral', 'Gridline / neutral'],
    ['text', 'Text'],
    ['positive', 'Positive'],
    ['negative', 'Negative']
  ];

  const palette = { id: 'custom', name: name, series: series };
  for (let s = 0; s < slots.length; s++) {
    const key = slots[s][0];
    const hex = normalizeHex_(input[key]);
    if (!hex) {
      return {
        ok: false,
        error: slots[s][1] + ' is not a colour: "' + shortText_(input[key]) +
          '". Use a hex colour such as #202124.'
      };
    }
    palette[key] = hex;
  }

  return { ok: true, palette: palette };
}

/**
 * Accepts #rgb, #rrggbb (with or without the #) and returns #rrggbb lowercase.
 * Returns null for anything else, including named colours and rgb() strings.
 */
function normalizeHex_(value) {
  if (value === null || value === undefined) return null;
  const match = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(String(value).trim());
  if (!match) return null;
  let hex = match[1].toLowerCase();
  if (hex.length === 3) {
    hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
  }
  return '#' + hex;
}

/** Single sRGB channel, linearised for the WCAG luminance formula. */
function channelLuminance_(value) {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** WCAG relative luminance of a hex colour, 0 (black) to 1 (white). */
function relativeLuminance_(hex) {
  const normalized = normalizeHex_(hex) || '#000000';
  const r = parseInt(normalized.substring(1, 3), 16);
  const g = parseInt(normalized.substring(3, 5), 16);
  const b = parseInt(normalized.substring(5, 7), 16);
  return 0.2126 * channelLuminance_(r) + 0.7152 * channelLuminance_(g) + 0.0722 * channelLuminance_(b);
}

/** WCAG contrast ratio between two hex colours, 1 to 21. */
function contrastRatio_(hexA, hexB) {
  const a = relativeLuminance_(hexA);
  const b = relativeLuminance_(hexB);
  const light = Math.max(a, b);
  const dark = Math.min(a, b);
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Font colour for a label written on a given cell background: whichever of the
 * palette's text colour and white contrasts more with that background. Dark
 * cells therefore get a light label without anyone guessing per palette.
 */
function labelColorOn_(backgroundHex, palette) {
  const bg = normalizeHex_(backgroundHex) || '#ffffff';
  const paletteText = normalizeHex_(palette && palette.text) || '#202124';
  return contrastRatio_(bg, paletteText) >= contrastRatio_(bg, '#ffffff') ? paletteText : '#ffffff';
}

/** Mixes two hex colours. amount 0 returns hexA, amount 1 returns hexB. */
function mixHex_(hexA, hexB, amount) {
  const a = normalizeHex_(hexA) || '#000000';
  const b = normalizeHex_(hexB) || '#ffffff';
  const t = Math.min(1, Math.max(0, amount));
  let out = '#';
  for (let i = 0; i < 3; i++) {
    const from = parseInt(a.substring(1 + i * 2, 3 + i * 2), 16);
    const to = parseInt(b.substring(1 + i * 2, 3 + i * 2), 16);
    const mixed = Math.round(from + (to - from) * t);
    out += (mixed < 16 ? '0' : '') + mixed.toString(16);
  }
  return out;
}

/** Lightens a colour towards white. amount 1 is white. */
function tintHex_(hex, amount) {
  return mixHex_(hex, '#ffffff', amount);
}

/** Series colour n, cycling through the palette. */
function seriesColor_(palette, index) {
  const colors = palette.series && palette.series.length ? palette.series : ['#1a73e8', '#9aa0a6'];
  return colors[index % colors.length];
}

/* ==========================================================================
 * Cell-rendered sheet charts
 *
 * Apps Script cannot rasterise an image without an outside service, and
 * Chartify does not send the user's data anywhere. These chart types are
 * therefore drawn as spreadsheet cells on a generated sheet: sized rows and
 * columns, background colours, merged title bands and value labels. Everything
 * is written with batched setValues / setBackgrounds / setFontColors calls over
 * the whole block.
 * ========================================================================== */

/**
 * The chart types Chartify draws into a sheet, with the data shape each needs.
 * The sidebar shows `shape` next to the picker.
 */
function getCellChartTypes() {
  return {
    success: true,
    trackCells: CHARTIFY_TRACK_CELLS,
    types: [
      {
        id: 'funnel',
        name: 'Funnel',
        shape: '2 columns: stage name, then that stage\'s number. One row per stage, ' +
          'in the order the stages happen. A first row whose second cell is not a number is read as a header.',
        draws: 'One centred band per stage, its width set by that stage\'s share of the largest stage, ' +
          'plus each stage\'s share of the first stage and of the stage above it.'
      },
      {
        id: 'bullet',
        name: 'Bullet',
        shape: '4 or more columns: label, actual, target, then one or more qualitative band ' +
          'upper limits in ascending order (for example 60, 80, 100). One row per measure.',
        draws: 'A shaded qualitative range with the actual value drawn along it and the target ' +
          'marked as a single dark cell. The bar takes the palette\'s positive colour when the ' +
          'actual reaches the target and the negative colour when it falls short.'
      },
      {
        id: 'waffle',
        name: 'Waffle (100 cells)',
        shape: '2 columns: category name, then a number of zero or more. Up to 10 categories.',
        draws: 'A 10 by 10 block where each cell is one per cent of the total. Cells are handed out ' +
          'by largest remainder so the block always adds up to exactly 100.'
      },
      {
        id: 'box',
        name: 'Box and whisker summary',
        shape: 'One column per series, each holding at least 5 numbers. A first row of text is read ' +
          'as the series names. Blank cells are skipped so columns may be uneven.',
        draws: 'Minimum, lower quartile, median, upper quartile and maximum for each column, drawn on a ' +
          'shared scale, with the numbers written beside the drawing.'
      },
      {
        id: 'dumbbell',
        name: 'Dumbbell (two points)',
        shape: '3 columns: label, first value, second value. One row per label. A first row whose ' +
          'second cell is not a number is read as a header and names the two points.',
        draws: 'The two values as marker cells joined by a connector, on a scale shared by every row, ' +
          'with the change between them coloured by direction.'
      }
    ]
  };
}

/**
 * Draws one of the cell-rendered chart types onto a sheet.
 *
 * @param {Object} request - {
 *   chartType, sourceRange (A1, blank for the current selection),
 *   targetSheet, numberFormat, title }
 * @return {Object} { success, sheetName, chartType, rows, columns, message }
 */
function buildCellChart(request) {
  try {
    const req = request || {};
    const chartType = String(req.chartType == null ? '' : req.chartType).trim();

    const catalogue = getCellChartTypes().types;
    let definition = null;
    for (let i = 0; i < catalogue.length; i++) {
      if (catalogue[i].id === chartType) definition = catalogue[i];
    }
    if (!definition) {
      return { success: false, error: 'Choose a chart type. Chartify cannot draw "' + shortText_(chartType) + '" into a sheet.' };
    }

    const source = resolveSourceRange_(req.sourceRange);
    if (!source.success) return source;

    const values = source.range.getValues();
    const palette = activePalette_();

    const context = {
      values: values,
      palette: palette,
      numberFormat: safeNumberFormat_(req.numberFormat),
      sourceLabel: source.label,
      startColumn: source.range.getColumn(),
      title: String(req.title == null ? '' : req.title).trim() || (definition.name + ' — ' + source.label)
    };

    let built;
    if (chartType === 'funnel') built = buildFunnelCanvas_(context);
    else if (chartType === 'bullet') built = buildBulletCanvas_(context);
    else if (chartType === 'waffle') built = buildWaffleCanvas_(context);
    else if (chartType === 'box') built = buildBoxCanvas_(context);
    else built = buildDumbbellCanvas_(context);

    if (!built.success) return built;

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const targetName = String(req.targetSheet == null ? '' : req.targetSheet).trim() || CHARTIFY_DEFAULT_CHART_SHEET;

    if (targetName.length > 100) {
      return { success: false, error: 'A sheet name can be at most 100 characters. Choose a shorter name for the chart sheet.' };
    }

    if (targetName === source.sheetName) {
      return {
        success: false,
        error: 'The chart sheet and the data sheet are both "' + targetName +
          '". Choose a different sheet name so drawing the chart cannot overwrite the data it is drawn from.'
      };
    }

    let sheet = ss.getSheetByName(targetName);
    let createdSheet = false;
    if (sheet) {
      const confirmation = confirmDestructiveSetup_(ss, [targetName]);
      if (!confirmation.proceed) {
        return { success: false, cancelled: true, error: confirmation.message, message: confirmation.message };
      }
      const maxRange = sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns());
      maxRange.breakApart();
      sheet.clear();
    } else {
      sheet = ss.insertSheet(targetName);
      createdSheet = true;
    }

    try {
      paintCanvas_(sheet, built.canvas);
    } catch (paintError) {
      // Do not leave an empty sheet behind when drawing fails.
      if (createdSheet) ss.deleteSheet(sheet);
      throw paintError;
    }
    ss.setActiveSheet(sheet);
    updateAnalytics('create_chart', chartType);

    return {
      success: true,
      chartType: chartType,
      sheetName: targetName,
      rows: built.canvas.rows,
      columns: built.canvas.cols,
      seriesCount: built.seriesCount,
      message: definition.name + ' drawn on the sheet "' + targetName + '" from ' + source.label +
        ' as ' + built.canvas.rows + ' by ' + built.canvas.cols + ' coloured cells.'
    };
  } catch (error) {
    console.error('Error building cell chart:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Resolves the range the chart is drawn from: an A1 string when one was typed,
 * otherwise whatever the user has selected in the sheet.
 */
function resolveSourceRange_(a1Notation) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const typed = String(a1Notation == null ? '' : a1Notation).trim();
    let range;

    if (typed) {
      try {
        // A range without a sheet name means the sheet the user is looking at.
        range = typed.indexOf('!') < 0 ? SpreadsheetApp.getActiveSheet().getRange(typed) : ss.getRange(typed);
      } catch (e) {
        return {
          success: false,
          error: '"' + shortText_(typed) + '" is not a range in this spreadsheet. Use A1 notation, ' +
            'for example A1:B7 or Data!A1:B7.'
        };
      }
    } else {
      range = SpreadsheetApp.getActiveRange();
      if (!range) {
        return { success: false, error: 'Nothing is selected. Select the data in the sheet, or type a range such as A1:B7.' };
      }
    }

    const sheet = range.getSheet();
    return {
      success: true,
      range: range,
      sheetName: sheet.getName(),
      label: sheet.getName() + '!' + range.getA1Notation()
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * Guards drawing over a sheet that already holds something.
 * Same shape as the portfolio's other setup guards: nothing is cleared until
 * the user answers YES to a prompt naming the sheet and what it holds.
 */
function confirmDestructiveSetup_(spreadsheet, sheetNames) {
  const populated = [];

  for (let i = 0; i < sheetNames.length; i++) {
    const sheet = spreadsheet.getSheetByName(sheetNames[i]);
    if (!sheet) continue;
    const rows = sheet.getLastRow();
    const cols = sheet.getLastColumn();
    if (rows > 0 && cols > 0) {
      populated.push('• ' + sheetNames[i] + ' — ' + rows + ' row' + (rows === 1 ? '' : 's') +
        ' by ' + cols + ' column' + (cols === 1 ? '' : 's') + ' of content and cell colours');
    }
  }

  if (populated.length === 0) {
    return { proceed: true, message: '' };
  }

  const ui = getUiSafe_();
  if (!ui) {
    return {
      proceed: false,
      message: 'Nothing was drawn: the sheet already holds content and there is no ' +
        'window available to confirm clearing it. Run this from the Chartify sidebar.'
    };
  }

  const response = ui.alert('Existing content will be cleared',
    'Drawing this chart clears the sheet first. The following will be permanently ' +
    'erased and replaced by the chart:\n\n' + populated.join('\n') +
    '\n\nThis cannot be undone. Continue?',
    ui.ButtonSet.YES_NO);

  if (response !== ui.Button.YES) {
    return { proceed: false, message: 'Nothing was drawn. The sheet was left exactly as it was.' };
  }

  return { proceed: true, message: '' };
}

/** The spreadsheet UI when one is available, otherwise null. */
function getUiSafe_() {
  try {
    return SpreadsheetApp.getUi();
  } catch (e) {
    return null;
  }
}

/**
 * Number format applied to the value labels. The user picks it, so no currency
 * symbol, decimal mark or grouping separator is ever assumed here.
 */
function safeNumberFormat_(format) {
  const wanted = String(format == null ? '' : format).trim();
  if (!wanted || wanted.length > 40) return 'General';
  return wanted;
}

/**
 * Text written to a cell must stay text. A label such as =IMPORTXML(...) or
 * +cmd|... from the user's data would otherwise become a live formula, so text
 * that starts like a formula gets a leading apostrophe. Numbers are untouched.
 */
function safeCellText_(value) {
  if (typeof value !== 'string') return value;
  return /^\s*[=+\-@]/.test(value) ? "'" + value : value;
}

/** Numeric reader: only real numbers and plain numeric text are accepted. */
function toNumber_(value) {
  if (typeof value === 'number' && isFinite(value)) return { ok: true, value: value };
  const text = String(value == null ? '' : value).trim();
  if (text && /^-?\d+(\.\d+)?$/.test(text)) return { ok: true, value: parseFloat(text) };
  return { ok: false, value: 0 };
}

/** True when every cell in the row is blank. */
function isBlankRow_(row) {
  for (let i = 0; i < row.length; i++) {
    if (String(row[i] == null ? '' : row[i]).trim() !== '') return false;
  }
  return true;
}

/** Shortened text for error messages. */
function shortText_(value) {
  const text = String(value == null ? '' : value).trim();
  return text.length > 24 ? text.substring(0, 24) + '…' : text;
}

/** Spreadsheet column letter for a 1-based column number. */
function columnLetter_(column) {
  let n = column;
  let letters = '';
  while (n > 0) {
    const remainder = (n - 1) % 26;
    letters = String.fromCharCode(65 + remainder) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/**
 * Reads a label column plus numeric columns out of the raw range.
 * @param {Array[]} values - raw range values
 * @param {number} numericCount - how many numeric columns follow the label, or -1 for all of them
 */
function readSeriesRows_(values, numericCount) {
  if (!values || !values.length || !values[0].length) {
    return { success: false, error: 'The selected range has no cells.' };
  }

  const cols = values[0].length;
  const wanted = numericCount < 0 ? cols - 1 : numericCount;

  let start = 0;
  let header = null;
  if (!toNumber_(values[0][1]).ok) {
    header = [];
    for (let c = 0; c < cols; c++) header.push(String(values[0][c] == null ? '' : values[0][c]).trim());
    start = 1;
  }

  const rows = [];
  for (let r = start; r < values.length; r++) {
    const row = values[r];
    if (isBlankRow_(row)) continue;

    const label = String(row[0] == null ? '' : row[0]).trim();
    if (!label) {
      return { success: false, error: 'Row ' + (r + 1) + ' of the selected range has values but no label in the first column.' };
    }

    const numbers = [];
    for (let c = 1; c <= wanted; c++) {
      const parsed = toNumber_(row[c]);
      if (!parsed.ok) {
        return {
          success: false,
          error: 'Row ' + (r + 1) + ' of the selected range ("' + shortText_(label) + '") has "' +
            shortText_(row[c]) + '" in column ' + (c + 1) + ' where a number is needed.'
        };
      }
      numbers.push(parsed.value);
    }
    rows.push({ label: label, numbers: numbers, rowNumber: r + 1 });
  }

  if (!rows.length) {
    return { success: false, error: 'The selected range holds no data rows once blank rows and the header are set aside.' };
  }

  return { success: true, header: header, rows: rows };
}

/* --------------------------------------------------------------------------
 * Canvas: an in-memory grid painted onto the sheet in one batch per property.
 * -------------------------------------------------------------------------- */

/** Builds a rows x cols array filled with one value. */
function matrix_(rows, cols, fill) {
  const out = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) row.push(fill);
    out.push(row);
  }
  return out;
}

/** A blank canvas: white cells, palette text colour, no formats. */
function newCanvas_(rows, cols, palette) {
  return {
    rows: rows,
    cols: cols,
    values: matrix_(rows, cols, ''),
    backgrounds: matrix_(rows, cols, '#ffffff'),
    fontColors: matrix_(rows, cols, labelColorOn_('#ffffff', palette)),
    fontWeights: matrix_(rows, cols, 'normal'),
    fontSizes: matrix_(rows, cols, 10),
    numberFormats: matrix_(rows, cols, 'General'),
    merges: [],
    columnWidths: [],
    rowHeights: [],
    labelCols: 1
  };
}

/**
 * Writes one label. The font colour is always computed from the background it
 * lands on, so a label on a dark cell comes out light.
 */
function putText_(canvas, row, col, value, background, palette, bold, numberFormat) {
  const bg = normalizeHex_(background) || '#ffffff';
  canvas.values[row - 1][col - 1] = safeCellText_(value);
  canvas.backgrounds[row - 1][col - 1] = bg;
  canvas.fontColors[row - 1][col - 1] = labelColorOn_(bg, palette);
  canvas.fontWeights[row - 1][col - 1] = bold ? 'bold' : 'normal';
  if (numberFormat) canvas.numberFormats[row - 1][col - 1] = numberFormat;
}

/** Colours a run of cells in one row. */
function fillCells_(canvas, row, startCol, count, background, palette) {
  const bg = normalizeHex_(background) || '#ffffff';
  for (let i = 0; i < count; i++) {
    const col = startCol + i;
    if (col < 1 || col > canvas.cols) continue;
    canvas.backgrounds[row - 1][col - 1] = bg;
    canvas.fontColors[row - 1][col - 1] = labelColorOn_(bg, palette);
  }
}

/**
 * Title band, subtitle and the closing note that states how the chart was made.
 */
function drawCanvasFrame_(canvas, palette, title, subtitle, note) {
  fillCells_(canvas, 1, 1, canvas.cols, palette.accent, palette);
  putText_(canvas, 1, 1, title, palette.accent, palette, true, null);
  canvas.fontSizes[0][0] = 13;
  canvas.merges.push([1, 1, 1, canvas.cols]);
  canvas.rowHeights.push([1, 1, 32]);

  putText_(canvas, 2, 1, subtitle, '#ffffff', palette, false, null);
  canvas.merges.push([2, 1, 1, canvas.cols]);

  const noteRow = canvas.rows;
  fillCells_(canvas, noteRow, 1, canvas.cols, tintHex_(palette.neutral, 0.86), palette);
  putText_(canvas, noteRow, 1, note, tintHex_(palette.neutral, 0.86), palette, false, null);
  canvas.merges.push([noteRow, 1, 1, canvas.cols]);
}

/** Header row across the label columns and the plot track. */
function drawHeaderRow_(canvas, palette, row, labels, trackStart, trackTitle) {
  fillCells_(canvas, row, 1, canvas.cols, palette.accent, palette);
  for (let i = 0; i < labels.length; i++) {
    putText_(canvas, row, i + 1, labels[i], palette.accent, palette, true, null);
  }
  if (trackTitle) putText_(canvas, row, trackStart, trackTitle, palette.accent, palette, true, null);
}

/** Writes the whole canvas to the sheet: one batched call per property. */
function paintCanvas_(sheet, canvas) {
  // A new sheet has 26 columns and 1000 rows; most charts are wider than that.
  if (sheet.getMaxColumns() < canvas.cols) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), canvas.cols - sheet.getMaxColumns());
  }
  if (sheet.getMaxRows() < canvas.rows) {
    sheet.insertRowsAfter(sheet.getMaxRows(), canvas.rows - sheet.getMaxRows());
  }

  const range = sheet.getRange(1, 1, canvas.rows, canvas.cols);
  range.setValues(canvas.values);
  range.setBackgrounds(canvas.backgrounds);
  range.setFontColors(canvas.fontColors);
  range.setFontWeights(canvas.fontWeights);
  range.setFontSizes(canvas.fontSizes);
  range.setNumberFormats(canvas.numberFormats);
  range.setVerticalAlignment('middle');
  range.setHorizontalAlignment('center');

  if (canvas.labelCols > 0) {
    sheet.getRange(1, 1, canvas.rows, canvas.labelCols).setHorizontalAlignment('left');
  }

  for (let i = 0; i < canvas.merges.length; i++) {
    const m = canvas.merges[i];
    sheet.getRange(m[0], m[1], m[2], m[3]).merge();
  }
  for (let w = 0; w < canvas.columnWidths.length; w++) {
    const cw = canvas.columnWidths[w];
    sheet.setColumnWidths(cw[0], cw[1], cw[2]);
  }
  for (let h = 0; h < canvas.rowHeights.length; h++) {
    const rh = canvas.rowHeights[h];
    sheet.setRowHeights(rh[0], rh[1], rh[2]);
  }
}

/** Position of a value on a track of CHARTIFY_TRACK_CELLS cells. */
function trackPosition_(value, min, max) {
  const span = max - min;
  if (!span) return 0;
  const cell = Math.round(((value - min) / span) * (CHARTIFY_TRACK_CELLS - 1));
  return Math.min(CHARTIFY_TRACK_CELLS - 1, Math.max(0, cell));
}

/* --------------------------------------------------------------------------
 * The chart types themselves
 * -------------------------------------------------------------------------- */

/**
 * Funnel: one centred band per stage, width proportional to the stage's value.
 */
function buildFunnelCanvas_(context) {
  const values = context.values;
  const palette = context.palette;

  if (!values.length || values[0].length !== 2) {
    return {
      success: false,
      error: 'A funnel needs exactly 2 columns — the stage name and the stage\'s number. The range ' +
        context.sourceLabel + ' has ' + (values.length ? values[0].length : 0) + '.'
    };
  }

  const read = readSeriesRows_(values, 1);
  if (!read.success) return read;

  const stages = read.rows;
  if (stages.length < 2) {
    return { success: false, error: 'A funnel needs at least 2 stages. The range ' + context.sourceLabel + ' holds ' + stages.length + '.' };
  }

  let max = 0;
  for (let i = 0; i < stages.length; i++) {
    const value = stages[i].numbers[0];
    if (value < 0) {
      return {
        success: false,
        error: 'Funnel stages cannot be negative: row ' + stages[i].rowNumber + ' of the selected range ("' +
          shortText_(stages[i].label) + '") is ' + value + '.'
      };
    }
    if (value > max) max = value;
  }
  if (max === 0) {
    return { success: false, error: 'Every stage in ' + context.sourceLabel + ' is zero, so there is nothing to draw.' };
  }

  const trackStart = 5;
  const cols = trackStart - 1 + CHARTIFY_TRACK_CELLS;
  const firstRow = 4;
  const rows = firstRow + stages.length + 1;
  const canvas = newCanvas_(rows, cols, palette);
  canvas.labelCols = 4;

  drawCanvasFrame_(canvas, palette, context.title,
    'Funnel of ' + stages.length + ' stages, drawn from ' + context.sourceLabel + '.',
    'Cell-rendered chart: every band above is spreadsheet cells with a background colour, not an inserted ' +
    'image. Band width is the stage\'s share of the largest stage across ' + CHARTIFY_TRACK_CELLS +
    ' cells. Shares are computed from your own values.');

  drawHeaderRow_(canvas, palette, 3,
    ['Stage', 'Value', 'Share of first', 'Share of previous'], trackStart,
    'Width = share of the largest stage');

  const trackBackground = tintHex_(palette.neutral, 0.9);
  const firstValue = stages[0].numbers[0];

  for (let s = 0; s < stages.length; s++) {
    const row = firstRow + s;
    const value = stages[s].numbers[0];
    const color = seriesColor_(palette, s);

    putText_(canvas, row, 1, stages[s].label, '#ffffff', palette, false, null);
    putText_(canvas, row, 2, value, '#ffffff', palette, false, context.numberFormat);
    if (firstValue > 0) putText_(canvas, row, 3, value / firstValue, '#ffffff', palette, false, '0.0%');
    if (s > 0 && stages[s - 1].numbers[0] > 0) {
      putText_(canvas, row, 4, value / stages[s - 1].numbers[0], '#ffffff', palette, false, '0.0%');
    }

    fillCells_(canvas, row, trackStart, CHARTIFY_TRACK_CELLS, trackBackground, palette);

    const width = value > 0 ? Math.max(1, Math.round((value / max) * CHARTIFY_TRACK_CELLS)) : 0;
    if (width > 0) {
      const left = trackStart + Math.floor((CHARTIFY_TRACK_CELLS - width) / 2);
      fillCells_(canvas, row, left, width, color, palette);
      putText_(canvas, row, left, stages[s].label, color, palette, false, null);
    }
  }

  canvas.columnWidths.push([1, 1, 150]);
  canvas.columnWidths.push([2, 1, 95]);
  canvas.columnWidths.push([3, 1, 95]);
  canvas.columnWidths.push([4, 1, 105]);
  canvas.columnWidths.push([trackStart, CHARTIFY_TRACK_CELLS, 14]);
  canvas.rowHeights.push([firstRow, stages.length, 26]);

  return { success: true, canvas: canvas, seriesCount: stages.length };
}

/**
 * Bullet: qualitative bands with the actual drawn along them and the target
 * marked, one measure per pair of rows.
 */
function buildBulletCanvas_(context) {
  const values = context.values;
  const palette = context.palette;

  if (!values.length || values[0].length < 4) {
    return {
      success: false,
      error: 'A bullet chart needs at least 4 columns — label, actual, target, then one or more band ' +
        'upper limits. The range ' + context.sourceLabel + ' has ' + (values.length ? values[0].length : 0) + '.'
    };
  }

  const read = readSeriesRows_(values, -1);
  if (!read.success) return read;

  const measures = read.rows;
  const bandCount = values[0].length - 3;

  for (let i = 0; i < measures.length; i++) {
    const numbers = measures[i].numbers;
    if (numbers[0] < 0 || numbers[1] < 0) {
      return {
        success: false,
        error: 'Bullet actuals and targets cannot be negative: row ' + measures[i].rowNumber +
          ' of the selected range ("' + shortText_(measures[i].label) + '").'
      };
    }
    for (let b = 3; b < numbers.length; b++) {
      if (numbers[b] <= numbers[b - 1]) {
        return {
          success: false,
          error: 'Band limits must ascend: row ' + measures[i].rowNumber + ' of the selected range ("' +
            shortText_(measures[i].label) + '") has ' + numbers[b] + ' after ' + numbers[b - 1] + '.'
        };
      }
    }
    if (numbers[2] <= 0) {
      return {
        success: false,
        error: 'The first band limit must be greater than zero: row ' + measures[i].rowNumber +
          ' of the selected range ("' + shortText_(measures[i].label) + '") has ' + numbers[2] + '.'
      };
    }
  }

  const trackStart = 4;
  const cols = trackStart - 1 + CHARTIFY_TRACK_CELLS;
  const firstRow = 4;
  const rows = firstRow + measures.length * 3 + 1;
  const canvas = newCanvas_(rows, cols, palette);
  canvas.labelCols = 3;

  const header = read.header;
  const actualLabel = header && header[1] ? header[1] : 'Actual';
  const targetLabel = header && header[2] ? header[2] : 'Target';

  drawCanvasFrame_(canvas, palette, context.title,
    'Bullet chart of ' + measures.length + ' measure' + (measures.length === 1 ? '' : 's') +
    ' with ' + bandCount + ' qualitative band' + (bandCount === 1 ? '' : 's') + ', drawn from ' + context.sourceLabel + '.',
    'Cell-rendered chart: the shaded strip is the qualitative range, the bar below it is the actual ' +
    'value and the single dark cell is the target. Each measure is scaled by its own highest band ' +
    'limit across ' + CHARTIFY_TRACK_CELLS + ' cells.');

  drawHeaderRow_(canvas, palette, 3, ['Measure', actualLabel, targetLabel], trackStart,
    'Bands, actual and target');

  for (let m = 0; m < measures.length; m++) {
    const bandRow = firstRow + m * 3;
    const barRow = bandRow + 1;
    const numbers = measures[m].numbers;
    const actual = numbers[0];
    const target = numbers[1];
    const bands = numbers.slice(2);
    const scaleMax = Math.max(bands[bands.length - 1], actual, target);

    putText_(canvas, barRow, 1, measures[m].label, '#ffffff', palette, false, null);
    putText_(canvas, barRow, 2, actual, '#ffffff', palette, false, context.numberFormat);
    putText_(canvas, barRow, 3, target, '#ffffff', palette, false, context.numberFormat);

    let bandStart = trackStart;
    for (let b = 0; b < bands.length; b++) {
      const upto = trackStart + Math.round((bands[b] / scaleMax) * CHARTIFY_TRACK_CELLS);
      const width = Math.max(0, Math.min(trackStart + CHARTIFY_TRACK_CELLS, upto) - bandStart);
      const shade = bands.length > 1 ? 0.55 + (0.35 * b) / (bands.length - 1) : 0.75;
      if (width > 0) fillCells_(canvas, bandRow, bandStart, width, tintHex_(palette.neutral, shade), palette);
      bandStart += width;
    }
    if (bandStart < trackStart + CHARTIFY_TRACK_CELLS) {
      fillCells_(canvas, bandRow, bandStart, trackStart + CHARTIFY_TRACK_CELLS - bandStart, tintHex_(palette.neutral, 0.93), palette);
    }

    fillCells_(canvas, barRow, trackStart, CHARTIFY_TRACK_CELLS, tintHex_(palette.neutral, 0.95), palette);
    const barWidth = actual > 0 ? Math.max(1, Math.round((actual / scaleMax) * CHARTIFY_TRACK_CELLS)) : 0;
    if (barWidth > 0) {
      fillCells_(canvas, barRow, trackStart, barWidth, actual >= target ? palette.positive : palette.negative, palette);
    }
    const targetCell = trackStart + Math.min(CHARTIFY_TRACK_CELLS - 1, Math.max(0, Math.round((target / scaleMax) * CHARTIFY_TRACK_CELLS) - 1));
    fillCells_(canvas, barRow, targetCell, 1, palette.text, palette);
  }

  canvas.columnWidths.push([1, 1, 160]);
  canvas.columnWidths.push([2, 1, 95]);
  canvas.columnWidths.push([3, 1, 95]);
  canvas.columnWidths.push([trackStart, CHARTIFY_TRACK_CELLS, 14]);

  return { success: true, canvas: canvas, seriesCount: measures.length };
}

/**
 * Waffle: 100 cells, each one per cent of the total, handed out by largest
 * remainder so the block always adds to exactly 100.
 */
function buildWaffleCanvas_(context) {
  const values = context.values;
  const palette = context.palette;

  if (!values.length || values[0].length !== 2) {
    return {
      success: false,
      error: 'A waffle chart needs exactly 2 columns — the category and its number. The range ' +
        context.sourceLabel + ' has ' + (values.length ? values[0].length : 0) + '.'
    };
  }

  const read = readSeriesRows_(values, 1);
  if (!read.success) return read;

  const categories = read.rows;
  if (categories.length > 10) {
    return { success: false, error: 'A 100-cell waffle can show at most 10 categories. The range ' + context.sourceLabel + ' holds ' + categories.length + '.' };
  }

  let total = 0;
  for (let i = 0; i < categories.length; i++) {
    const value = categories[i].numbers[0];
    if (value < 0) {
      return {
        success: false,
        error: 'Waffle values cannot be negative: row ' + categories[i].rowNumber + ' of the selected range ("' +
          shortText_(categories[i].label) + '") is ' + value + '.'
      };
    }
    total += value;
  }
  if (total === 0) {
    return { success: false, error: 'The values in ' + context.sourceLabel + ' add up to zero, so there are no shares to draw.' };
  }

  // Largest remainder: floor every share, then hand the leftover cells to the
  // categories with the biggest fractional parts, so the 100 cells always add up.
  const exact = [];
  const cells = [];
  let assigned = 0;
  for (let i = 0; i < categories.length; i++) {
    const share = (categories[i].numbers[0] / total) * 100;
    exact.push(share);
    const whole = Math.floor(share);
    cells.push(whole);
    assigned += whole;
  }
  const byRemainder = [];
  for (let i = 0; i < categories.length; i++) byRemainder.push(i);
  byRemainder.sort(function (a, b) {
    return (exact[b] - Math.floor(exact[b])) - (exact[a] - Math.floor(exact[a]));
  });
  let leftover = 100 - assigned;
  let next = 0;
  while (leftover > 0) {
    cells[byRemainder[next % byRemainder.length]] += 1;
    next++;
    leftover--;
  }

  const gridRow = 4;
  const legendCol = 12;
  const cols = 15;
  const rows = gridRow + Math.max(10, categories.length) + 1;
  const canvas = newCanvas_(rows, cols, palette);
  canvas.labelCols = 0;

  drawCanvasFrame_(canvas, palette, context.title,
    'Waffle of ' + categories.length + ' categor' + (categories.length === 1 ? 'y' : 'ies') +
    ', drawn from ' + context.sourceLabel + '.',
    'Cell-rendered chart: each of the 100 squares is one spreadsheet cell and one per cent of the total. ' +
    'Cells are handed out by largest remainder, so they always add up to exactly 100.');

  fillCells_(canvas, 3, 1, cols, palette.accent, palette);
  putText_(canvas, 3, 1, 'Each cell = 1% of ' + total, palette.accent, palette, true, null);
  putText_(canvas, 3, legendCol, 'Category', palette.accent, palette, true, null);
  putText_(canvas, 3, legendCol + 1, 'Value', palette.accent, palette, true, null);
  putText_(canvas, 3, legendCol + 2, 'Share', palette.accent, palette, true, null);
  putText_(canvas, 3, legendCol + 3, 'Cells', palette.accent, palette, true, null);

  const empty = tintHex_(palette.neutral, 0.92);
  for (let r = 0; r < 10; r++) {
    fillCells_(canvas, gridRow + r, 1, 10, empty, palette);
  }

  let placed = 0;
  for (let i = 0; i < categories.length; i++) {
    const color = seriesColor_(palette, i);
    for (let c = 0; c < cells[i]; c++) {
      const index = placed + c;
      const row = gridRow + Math.floor(index / 10);
      const col = (index % 10) + 1;
      fillCells_(canvas, row, col, 1, color, palette);
    }
    placed += cells[i];

    const legendRow = gridRow + i;
    putText_(canvas, legendRow, legendCol, categories[i].label, color, palette, false, null);
    putText_(canvas, legendRow, legendCol + 1, categories[i].numbers[0], '#ffffff', palette, false, context.numberFormat);
    putText_(canvas, legendRow, legendCol + 2, categories[i].numbers[0] / total, '#ffffff', palette, false, '0.0%');
    putText_(canvas, legendRow, legendCol + 3, cells[i], '#ffffff', palette, false, '0');
  }

  canvas.columnWidths.push([1, 10, 26]);
  canvas.columnWidths.push([11, 1, 16]);
  canvas.columnWidths.push([legendCol, 1, 150]);
  canvas.columnWidths.push([legendCol + 1, 1, 95]);
  canvas.columnWidths.push([legendCol + 2, 1, 75]);
  canvas.columnWidths.push([legendCol + 3, 1, 60]);
  canvas.rowHeights.push([gridRow, 10, 26]);

  return { success: true, canvas: canvas, seriesCount: categories.length };
}

/**
 * Box and whisker: the five-number summary of each numeric column, drawn on a
 * scale shared by every series.
 */
function buildBoxCanvas_(context) {
  const values = context.values;
  const palette = context.palette;

  if (!values.length || !values[0].length) {
    return { success: false, error: 'The range ' + context.sourceLabel + ' has no cells.' };
  }

  const colCount = values[0].length;
  let start = 0;
  let headerRow = null;
  let firstRowIsText = true;
  for (let c = 0; c < colCount; c++) {
    if (toNumber_(values[0][c]).ok) firstRowIsText = false;
  }
  if (firstRowIsText && !isBlankRow_(values[0])) {
    headerRow = values[0];
    start = 1;
  }

  const series = [];
  for (let c = 0; c < colCount; c++) {
    const numbers = [];
    for (let r = start; r < values.length; r++) {
      const raw = values[r][c];
      if (String(raw == null ? '' : raw).trim() === '') continue;
      const parsed = toNumber_(raw);
      if (!parsed.ok) {
        return {
          success: false,
          error: 'Row ' + (r + 1) + ', column ' + (c + 1) + ' of the selected range holds "' +
            shortText_(raw) + '" where a number is needed. Box plots read numbers only.'
        };
      }
      numbers.push(parsed.value);
    }

    if (numbers.length < 5) {
      const name = headerRow && String(headerRow[c] || '').trim()
        ? String(headerRow[c]).trim()
        : 'Column ' + columnLetter_(context.startColumn + c);
      return {
        success: false,
        error: 'Series "' + shortText_(name) + '" holds ' + numbers.length +
          ' number' + (numbers.length === 1 ? '' : 's') + '. A five-number summary needs at least 5.'
      };
    }

    numbers.sort(function (a, b) { return a - b; });
    series.push({
      name: headerRow && String(headerRow[c] || '').trim()
        ? String(headerRow[c]).trim()
        : 'Column ' + columnLetter_(context.startColumn + c),
      values: numbers,
      min: numbers[0],
      q1: quantile_(numbers, 0.25),
      median: quantile_(numbers, 0.5),
      q3: quantile_(numbers, 0.75),
      max: numbers[numbers.length - 1]
    });
  }

  let scaleMin = series[0].min;
  let scaleMax = series[0].max;
  for (let s = 0; s < series.length; s++) {
    if (series[s].min < scaleMin) scaleMin = series[s].min;
    if (series[s].max > scaleMax) scaleMax = series[s].max;
  }

  const trackStart = 8;
  const cols = trackStart - 1 + CHARTIFY_TRACK_CELLS;
  const firstRow = 4;
  const rows = firstRow + series.length + 1;
  const canvas = newCanvas_(rows, cols, palette);
  canvas.labelCols = 7;

  drawCanvasFrame_(canvas, palette, context.title,
    'Five-number summary of ' + series.length + ' series, drawn from ' + context.sourceLabel + '.',
    'Cell-rendered chart: the pale run is the minimum-to-maximum whisker, the solid run is the quartile ' +
    'box and the darker cell is the median. Quartiles are interpolated between the sorted values, and ' +
    'every series shares one scale across ' + CHARTIFY_TRACK_CELLS + ' cells.');

  drawHeaderRow_(canvas, palette, 3,
    ['Series', 'Minimum', 'Lower quartile', 'Median', 'Upper quartile', 'Maximum', 'Count'],
    trackStart, 'Shared scale, minimum to maximum');

  const whisker = tintHex_(palette.neutral, 0.72);
  const empty = tintHex_(palette.neutral, 0.94);

  for (let s = 0; s < series.length; s++) {
    const row = firstRow + s;
    const item = series[s];
    const color = seriesColor_(palette, s);

    putText_(canvas, row, 1, item.name, '#ffffff', palette, false, null);
    putText_(canvas, row, 2, item.min, '#ffffff', palette, false, context.numberFormat);
    putText_(canvas, row, 3, item.q1, '#ffffff', palette, false, context.numberFormat);
    putText_(canvas, row, 4, item.median, '#ffffff', palette, false, context.numberFormat);
    putText_(canvas, row, 5, item.q3, '#ffffff', palette, false, context.numberFormat);
    putText_(canvas, row, 6, item.max, '#ffffff', palette, false, context.numberFormat);
    putText_(canvas, row, 7, item.values.length, '#ffffff', palette, false, '0');

    fillCells_(canvas, row, trackStart, CHARTIFY_TRACK_CELLS, empty, palette);

    const minCell = trackPosition_(item.min, scaleMin, scaleMax);
    const q1Cell = trackPosition_(item.q1, scaleMin, scaleMax);
    const medianCell = trackPosition_(item.median, scaleMin, scaleMax);
    const q3Cell = trackPosition_(item.q3, scaleMin, scaleMax);
    const maxCell = trackPosition_(item.max, scaleMin, scaleMax);

    fillCells_(canvas, row, trackStart + minCell, maxCell - minCell + 1, whisker, palette);
    fillCells_(canvas, row, trackStart + q1Cell, q3Cell - q1Cell + 1, color, palette);
    fillCells_(canvas, row, trackStart + medianCell, 1, mixHex_(color, palette.text, 0.55), palette);
  }

  canvas.columnWidths.push([1, 1, 150]);
  canvas.columnWidths.push([2, 5, 95]);
  canvas.columnWidths.push([7, 1, 60]);
  canvas.columnWidths.push([trackStart, CHARTIFY_TRACK_CELLS, 14]);
  canvas.rowHeights.push([firstRow, series.length, 24]);

  return { success: true, canvas: canvas, seriesCount: series.length };
}

/**
 * Dumbbell: two values per row joined by a connector, on one shared scale.
 */
function buildDumbbellCanvas_(context) {
  const values = context.values;
  const palette = context.palette;

  if (!values.length || values[0].length !== 3) {
    return {
      success: false,
      error: 'A dumbbell chart needs exactly 3 columns — the label and its two values. The range ' +
        context.sourceLabel + ' has ' + (values.length ? values[0].length : 0) + '.'
    };
  }

  const read = readSeriesRows_(values, 2);
  if (!read.success) return read;

  const items = read.rows;
  const header = read.header;
  const firstLabel = header && header[1] ? header[1] : 'First value';
  const secondLabel = header && header[2] ? header[2] : 'Second value';

  let scaleMin = items[0].numbers[0];
  let scaleMax = items[0].numbers[0];
  for (let i = 0; i < items.length; i++) {
    for (let n = 0; n < 2; n++) {
      const value = items[i].numbers[n];
      if (value < scaleMin) scaleMin = value;
      if (value > scaleMax) scaleMax = value;
    }
  }

  const trackStart = 5;
  const cols = trackStart - 1 + CHARTIFY_TRACK_CELLS;
  const firstRow = 4;
  const rows = firstRow + items.length + 1;
  const canvas = newCanvas_(rows, cols, palette);
  canvas.labelCols = 4;

  drawCanvasFrame_(canvas, palette, context.title,
    'Dumbbell of ' + items.length + ' row' + (items.length === 1 ? '' : 's') +
    ', drawn from ' + context.sourceLabel + '.',
    'Cell-rendered chart: the two marker cells are the two values and the pale run between them is the ' +
    'distance travelled. Every row shares one scale across ' + CHARTIFY_TRACK_CELLS +
    ' cells, and the change column is your own subtraction.');

  drawHeaderRow_(canvas, palette, 3, ['Label', firstLabel, secondLabel, 'Change'], trackStart,
    'Shared scale, lowest to highest value');

  const connector = tintHex_(palette.neutral, 0.7);
  const empty = tintHex_(palette.neutral, 0.94);
  const firstColor = seriesColor_(palette, 0);
  const secondColor = seriesColor_(palette, 1);

  for (let i = 0; i < items.length; i++) {
    const row = firstRow + i;
    const from = items[i].numbers[0];
    const to = items[i].numbers[1];
    const change = to - from;

    putText_(canvas, row, 1, items[i].label, '#ffffff', palette, false, null);
    putText_(canvas, row, 2, from, '#ffffff', palette, false, context.numberFormat);
    putText_(canvas, row, 3, to, '#ffffff', palette, false, context.numberFormat);
    putText_(canvas, row, 4, change,
      change === 0 ? '#ffffff' : tintHex_(change > 0 ? palette.positive : palette.negative, 0.82),
      palette, false, context.numberFormat);

    fillCells_(canvas, row, trackStart, CHARTIFY_TRACK_CELLS, empty, palette);

    const fromCell = trackPosition_(from, scaleMin, scaleMax);
    const toCell = trackPosition_(to, scaleMin, scaleMax);
    const left = Math.min(fromCell, toCell);
    const right = Math.max(fromCell, toCell);
    fillCells_(canvas, row, trackStart + left, right - left + 1, connector, palette);
    fillCells_(canvas, row, trackStart + fromCell, 1, firstColor, palette);
    fillCells_(canvas, row, trackStart + toCell, 1, secondColor, palette);
  }

  canvas.columnWidths.push([1, 1, 150]);
  canvas.columnWidths.push([2, 3, 95]);
  canvas.columnWidths.push([trackStart, CHARTIFY_TRACK_CELLS, 14]);
  canvas.rowHeights.push([firstRow, items.length, 24]);

  return { success: true, canvas: canvas, seriesCount: items.length };
}

/**
 * Quantile of an ascending array, interpolating between neighbours the same way
 * a spreadsheet's QUARTILE does.
 */
function quantile_(sorted, p) {
  const position = (sorted.length - 1) * p;
  const base = Math.floor(position);
  const rest = position - base;
  if (sorted[base + 1] === undefined) return sorted[base];
  return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
}

/**
 * Runs once, the moment the add-on is installed.
 *
 * Without this the menu only appears the next time the file is opened, so a
 * new user installs the add-on, looks at an unchanged spreadsheet, and
 * reasonably concludes it is broken. onOpen builds the same menu, so this
 * simply runs it now.
 */
function onInstall(e) {
  onOpen(e);
}
