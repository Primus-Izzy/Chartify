# Chartify

**Author:** [Isreal Oyarinde](https://github.com/Primus-Izzy)

## 1. Summary

This Google Sheets add-on provides a collection of advanced, interactive charts that are not available in the native Google Sheets chart editor. It aims to be a free alternative to paid charting add-ons like ChartExpo. The add-on will render the charts using client-side JavaScript libraries within a sidebar or dialog, providing a rich and interactive experience. The charts can then be exported as images and inserted into the sheet.

## 2. Core Features

*   **Advanced Chart Types:**
    *   Sankey diagrams
    *   Likert scales
    *   Marimekko charts
    *   Sunburst charts
    *   Word clouds
*   **Interactive Elements:**
    *   Tooltips with detailed information on hover.
    *   Zooming and panning for complex charts.
    *   Clickable chart elements to filter data.
*   **Customization:**
    *   Control over colors, fonts, and other visual elements.
*   **Export to Image:**
    *   Export the generated chart as a PNG image.
    *   Insert the image directly into the Google Sheet.

## 3. Technical Stack

*   **Backend:** Google Apps Script.
*   **Frontend:** A sidebar or dialog built with HTML Service. The charts will be rendered using a client-side JavaScript charting library, such as Google Charts, D3.js, or Chart.js.
*   **Data Storage:** The add-on will not store any user data. It will read data directly from the active sheet to generate the charts.

## 4. Implementation Roadmap

### Phase 1: Core Charts (MVP)
*   Implement a few of the most popular advanced chart types, such as Sankey and Likert charts.
*   Create a sidebar UI that allows the user to select a chart type and the data range to use.
*   Render the chart in the sidebar using a client-side library.
*   Implement the "Export to Image" feature.

### Phase 2: Theming
*   Add options for customizing the appearance of the charts (e.g., colors, fonts).
*   Create a few pre-built themes that users can choose from.

### Phase 3: Animations
*   Add subtle animations to the charts to make them more engaging.

### Phase 4: Dashboards
*   Allow users to combine multiple charts into a single dashboard.
*   The dashboard could be displayed in a separate dialog or as a full-screen web app.

## 5. Market and Competition

*   **Target Audience:** Data analysts, researchers, and anyone who needs to create compelling data visualizations.
*   **Key Competitors:** [ChartExpo](https://chartexpo.com/)
*   **Competitive Advantage:**
    *   **Free:** The add-on will be completely free.
    *   **No External Servers:** All charts are rendered in the client, so no data is sent to external servers.
    *   **Open Source:** The add-on could be open-sourced to encourage community contributions.

## 6. Go-To-Market Strategy

*   **Positioning:** "Beautiful, interactive charts for your Google Sheets, for free."
*   **Distribution:** Publish on the Google Workspace Marketplace.
*   **Content:** Create a gallery of example charts and tutorials on how to create each chart type.

## 7. Technical Feasibility and Quotas

*   The application is technically feasible using Google Apps Script and client-side JavaScript libraries.
*   **Quotas to consider:**
    *   There are no major quota limitations for this type of add-on, as the heavy lifting of rendering the charts is done on the client-side.
*   **Important Considerations:**
    *   The add-on will need to bundle the necessary JavaScript charting libraries, which will increase the size of the script project.
    *   The performance of the charts will depend on the user's browser and the complexity of the data.