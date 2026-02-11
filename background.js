/**
 * Background Service Worker for YouTube Video Preview Extension
 * Handles side panel behavior
 */

// Opens the side panel when the extension action button is clicked
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// Listen for extension installation/update
chrome.runtime.onInstalled.addListener(() => {
    console.log('YouTube Video Preview extension installed/updated');
});
