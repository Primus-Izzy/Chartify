/**
 * Chartify - Advanced Interactive Charts for Google Sheets
 * Author: Isreal Oyarinde
 * 
 * A Google Sheets add-on that provides advanced, interactive charts
 * not available in the native chart editor.
 */

// Global constants
const CHARTIFY_VERSION = '1.0.0';
const DEFAULT_THEME = 'modern';

/**
 * Creates the menu when the spreadsheet is opened
 */
function onOpen() {
  try {
    const ui = SpreadsheetApp.getUi();
    ui.createMenu('Chartify')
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
 * Opens the main chart builder sidebar
 */
function openChartBuilder() {
  try {
    const html = HtmlService.createHtmlOutputFromFile('Sidebar')
      .setTitle('Chartify - Chart Builder')
      .setWidth(400);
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
      .setWidth(500)
      .setHeight(400);
    SpreadsheetApp.getUi().showModalDialog(html, 'Settings');
  } catch (error) {
    console.error('Error opening settings:', error);
    SpreadsheetApp.getUi().alert('Error opening settings. Please try again.');
  }
}

/**
 * Gets data from the selected range for chart creation
 */
function getSelectedData() {
  try {
    const sheet = SpreadsheetApp.getActiveSheet();
    const range = sheet.getActiveRange();
    
    if (!range) {
      throw new Error('No data selected. Please select a range of data first.');
    }
    
    const values = range.getValues();
    const numRows = values.length;
    const numCols = values[0].length;
    
    if (numRows < 2 || numCols < 2) {
      throw new Error('Please select at least 2 rows and 2 columns of data.');
    }
    
    // Process the data
    const headers = values[0];
    const data = values.slice(1);
    
    // Get range information
    const rangeInfo = {
      sheet: sheet.getName(),
      range: range.getA1Notation(),
      numRows: numRows,
      numCols: numCols
    };
    
    return {
      success: true,
      headers: headers,
      data: data,
      rangeInfo: rangeInfo,
      rawValues: values
    };
    
  } catch (error) {
    console.error('Error getting selected data:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Gets data from a specific range notation
 */
function getDataFromRange(rangeNotation) {
  try {
    const sheet = SpreadsheetApp.getActiveSheet();
    const range = sheet.getRange(rangeNotation);
    const values = range.getValues();
    
    if (values.length === 0) {
      throw new Error('No data found in the specified range.');
    }
    
    const headers = values[0];
    const data = values.slice(1);
    
    return {
      success: true,
      headers: headers,
      data: data,
      rangeInfo: {
        sheet: sheet.getName(),
        range: rangeNotation,
        numRows: values.length,
        numCols: values[0].length
      }
    };
    
  } catch (error) {
    console.error('Error getting data from range:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Creates a chart configuration
 */
function createChartConfig(chartType, chartOptions) {
  try {
    // Validate chart type
    const supportedCharts = [
      'sankey', 'likert', 'marimekko', 'sunburst', 
      'wordcloud', 'treemap', 'timeline', 'gantt',
      'waterfall', 'funnel', 'radar', 'bubble'
    ];
    
    if (!supportedCharts.includes(chartType)) {
      throw new Error(`Unsupported chart type: ${chartType}`);
    }
    
    // Get current timestamp
    const timestamp = new Date().getTime();
    const chartId = `chart_${timestamp}`;
    
    // Create chart configuration
    const config = {
      id: chartId,
      type: chartType,
      options: chartOptions || {},
      theme: chartOptions.theme || DEFAULT_THEME,
      created: new Date().toISOString(),
      version: CHARTIFY_VERSION
    };
    
    // Save chart configuration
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
 * Saves chart configuration to PropertiesService
 */
function saveChartConfig(chartId, config) {
  try {
    const properties = PropertiesService.getDocumentProperties();
    properties.setProperty(`chartify_config_${chartId}`, JSON.stringify(config));
    
    // Update chart list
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
    
    // Add new chart to list if not already present
    if (!chartList.includes(chartId)) {
      chartList.push(chartId);
      properties.setProperty(chartListKey, JSON.stringify(chartList));
    }
    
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

/**
 * Gets all saved charts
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
          theme: config.theme
        });
      }
    }
    
    return charts;
  } catch (error) {
    console.error('Error getting all charts:', error);
    return [];
  }
}

/**
 * Deletes a chart configuration
 */
function deleteChart(chartId) {
  try {
    const properties = PropertiesService.getDocumentProperties();
    
    // Remove chart config
    properties.deleteProperty(`chartify_config_${chartId}`);
    
    // Update chart list
    const chartListKey = 'chartify_chart_list';
    const chartListStr = properties.getProperty(chartListKey);
    
    if (chartListStr) {
      let chartList = JSON.parse(chartListStr);
      chartList = chartList.filter(id => id !== chartId);
      properties.setProperty(chartListKey, JSON.stringify(chartList));
    }
    
    return { success: true };
  } catch (error) {
    console.error('Error deleting chart:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Exports chart as image to Google Drive
 */
function exportChartImage(chartId, imageData) {
  try {
    const config = getChartConfig(chartId);
    if (!config) {
      throw new Error('Chart configuration not found');
    }
    
    // Decode base64 image data
    const base64Data = imageData.replace(/^data:image\/png;base64,/, '');
    const blob = Utilities.newBlob(
      Utilities.base64Decode(base64Data), 
      'image/png', 
      `chartify_${config.type}_${chartId}.png`
    );
    
    // Save to Google Drive
    const file = DriveApp.createFile(blob);
    
    // Insert image into sheet
    const sheet = SpreadsheetApp.getActiveSheet();
    const insertedImage = sheet.insertImage(file, 2, 2); // Insert at cell B2
    
    return {
      success: true,
      fileId: file.getId(),
      fileName: file.getName(),
      fileUrl: file.getUrl()
    };
    
  } catch (error) {
    console.error('Error exporting chart image:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Gets user settings
 */
function getUserSettings() {
  try {
    const properties = PropertiesService.getDocumentProperties();
    const settingsStr = properties.getProperty('chartify_user_settings');
    
    if (!settingsStr) {
      // Return default settings
      const defaultSettings = {
        theme: DEFAULT_THEME,
        autoExport: false,
        animations: true,
        tooltips: true,
        exportFormat: 'png',
        chartSize: 'medium'
      };
      
      // Save default settings
      properties.setProperty('chartify_user_settings', JSON.stringify(defaultSettings));
      return defaultSettings;
    }
    
    return JSON.parse(settingsStr);
  } catch (error) {
    console.error('Error getting user settings:', error);
    return {
      theme: DEFAULT_THEME,
      autoExport: false,
      animations: true,
      tooltips: true,
      exportFormat: 'png',
      chartSize: 'medium'
    };
  }
}

/**
 * Updates user settings
 */
function updateUserSettings(newSettings) {
  try {
    const properties = PropertiesService.getDocumentProperties();
    const currentSettings = getUserSettings();
    
    // Merge settings
    const updatedSettings = { ...currentSettings, ...newSettings };
    
    properties.setProperty('chartify_user_settings', JSON.stringify(updatedSettings));
    
    return { success: true, settings: updatedSettings };
  } catch (error) {
    console.error('Error updating user settings:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Gets chart analytics data
 */
function getChartAnalytics() {
  try {
    const properties = PropertiesService.getDocumentProperties();
    const analyticsStr = properties.getProperty('chartify_analytics');
    
    if (!analyticsStr) {
      return {
        totalCharts: 0,
        chartTypes: {},
        exportsCount: 0,
        lastUsed: null
      };
    }
    
    return JSON.parse(analyticsStr);
  } catch (error) {
    console.error('Error getting chart analytics:', error);
    return {
      totalCharts: 0,
      chartTypes: {},
      exportsCount: 0,
      lastUsed: null
    };
  }
}

/**
 * Updates analytics when chart is created or used
 */
function updateAnalytics(action, chartType) {
  try {
    const properties = PropertiesService.getDocumentProperties();
    let analytics = getChartAnalytics();
    
    const now = new Date().toISOString();
    
    switch (action) {
      case 'create_chart':
        analytics.totalCharts = (analytics.totalCharts || 0) + 1;
        analytics.chartTypes = analytics.chartTypes || {};
        analytics.chartTypes[chartType] = (analytics.chartTypes[chartType] || 0) + 1;
        analytics.lastUsed = now;
        break;
        
      case 'export_chart':
        analytics.exportsCount = (analytics.exportsCount || 0) + 1;
        analytics.lastUsed = now;
        break;
    }
    
    properties.setProperty('chartify_analytics', JSON.stringify(analytics));
    return analytics;
  } catch (error) {
    console.error('Error updating analytics:', error);
    return null;
  }
}

/**
 * Validates data for specific chart types
 */
function validateDataForChart(chartType, data) {
  try {
    const validation = { isValid: true, messages: [] };
    
    if (!data || !data.headers || !data.data) {
      return { isValid: false, error: 'Invalid data structure' };
    }
    
    const numCols = data.headers.length;
    const numRows = data.data.length;
    
    switch (chartType) {
      case 'sankey':
        if (numCols < 3) {
          validation.isValid = false;
          validation.messages.push('Sankey diagrams require at least 3 columns (Source, Target, Value)');
        }
        break;
        
      case 'sunburst':
        if (numCols < 2) {
          validation.isValid = false;
          validation.messages.push('Sunburst charts require at least 2 columns (Category, Value)');
        }
        break;
        
      case 'treemap':
        if (numCols < 2) {
          validation.isValid = false;
          validation.messages.push('Treemap charts require at least 2 columns (Category, Value)');
        }
        break;
        
      case 'wordcloud':
        if (numCols < 2) {
          validation.isValid = false;
          validation.messages.push('Word clouds require at least 2 columns (Word, Frequency)');
        }
        break;
        
      case 'bubble':
        if (numCols < 4) {
          validation.isValid = false;
          validation.messages.push('Bubble charts require at least 4 columns (X, Y, Size, Category)');
        }
        break;
    }
    
    if (numRows < 1) {
      validation.isValid = false;
      validation.messages.push('At least one row of data is required');
    }
    
    return validation;
  } catch (error) {
    console.error('Error validating data:', error);
    return { isValid: false, error: error.message };
  }
}

/**
 * Gets sample data for chart types
 */
function getSampleData(chartType) {
  const sampleData = {
    sankey: {
      headers: ['From', 'To', 'Weight'],
      data: [
        ['A', 'X', 5],
        ['A', 'Y', 7],
        ['A', 'Z', 6],
        ['B', 'X', 2],
        ['B', 'Y', 9],
        ['B', 'Z', 4]
      ]
    },
    sunburst: {
      headers: ['Category', 'Subcategory', 'Value'],
      data: [
        ['Tech', 'Software', 120],
        ['Tech', 'Hardware', 80],
        ['Finance', 'Banking', 90],
        ['Finance', 'Insurance', 70],
        ['Retail', 'Online', 110],
        ['Retail', 'Physical', 60]
      ]
    },
    wordcloud: {
      headers: ['Word', 'Frequency'],
      data: [
        ['Analytics', 45],
        ['Data', 38],
        ['Charts', 32],
        ['Visualization', 28],
        ['Insights', 25],
        ['Reports', 22]
      ]
    },
    treemap: {
      headers: ['Category', 'Value'],
      data: [
        ['Product A', 45],
        ['Product B', 38],
        ['Product C', 32],
        ['Product D', 28],
        ['Product E', 25]
      ]
    }
  };
  
  return sampleData[chartType] || sampleData.sankey;
}

/**
 * Shows about dialog
 */
function showAbout() {
  const ui = SpreadsheetApp.getUi();
  ui.alert(
    'About Chartify',
    `Chartify v${CHARTIFY_VERSION}\n\n` +
    'Advanced Interactive Charts for Google Sheets\n' +
    'Created by Isreal Oyarinde\n\n' +
    'Features:\n' +
    '• Advanced chart types (Sankey, Sunburst, Word Cloud, etc.)\n' +
    '• Interactive elements with tooltips\n' +
    '• Customizable themes and colors\n' +
    '• Export charts as images\n' +
    '• No external servers - all processing is client-side',
    ui.ButtonSet.OK
  );
}

/**
 * Export current chart (placeholder for context menu)
 */
function exportCurrentChart() {
  SpreadsheetApp.getUi().alert(
    'Export Chart',
    'Please use the Export button within the Chart Builder to export your charts.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

/**
 * Include external HTML files
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Gets version information
 */
function getVersion() {
  return {
    version: CHARTIFY_VERSION,
    name: 'Chartify',
    author: 'Isreal Oyarinde'
  };
}