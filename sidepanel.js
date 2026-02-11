// YouTube Video Preview - Side Panel Script

// DOM Elements
const thumbnailDropZone = document.getElementById('thumbnailDropZone');
const thumbnailInput = document.getElementById('thumbnailInput');
const thumbnailPreview = document.getElementById('thumbnailPreview');
const thumbnailPlaceholder = document.getElementById('thumbnailPlaceholder');

const avatarDropZone = document.getElementById('avatarDropZone');
const avatarInput = document.getElementById('avatarInput');
const avatarPreview = document.getElementById('avatarPreview');
const avatarPlaceholder = document.getElementById('avatarPlaceholder');

const videoTitle = document.getElementById('videoTitle');
const channelName = document.getElementById('channelName');
const videoMetadata = document.getElementById('videoMetadata');

const selectFromPageBtn = document.getElementById('selectFromPage');
const injectPreviewBtn = document.getElementById('injectPreview');
const clearDataBtn = document.getElementById('clearData');

// State
let previewData = {
    thumbnail: '',
    title: '',
    channelAvatar: '',
    channelName: '',
    metadata: ''
};
let selectionMessageListener = null;

function clearSelectionMessageListener() {
    if (selectionMessageListener) {
        chrome.runtime.onMessage.removeListener(selectionMessageListener);
        selectionMessageListener = null;
    }
}

function isYouTubeUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') {
        return false;
    }

    try {
        const parsedUrl = new URL(rawUrl);
        const hostname = parsedUrl.hostname.toLowerCase();
        return hostname === 'youtube.com' || hostname.endsWith('.youtube.com');
    } catch (error) {
        return false;
    }
}

async function getActiveTab() {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!Array.isArray(tabs) || tabs.length === 0) {
        return null;
    }
    return tabs[0];
}

// Initialize popup
document.addEventListener('DOMContentLoaded', async () => {
    await loadSavedData();
    setupEventListeners();
});

// Load saved data from storage
async function loadSavedData() {
    try {
        const data = await chrome.storage.local.get('previewData');
        if (data.previewData) {
            previewData = data.previewData;
            updateUI();
        }
    } catch (error) {
        console.error('Error loading saved data:', error);
    }
}

// Save data to storage
async function saveData() {
    try {
        await chrome.storage.local.set({ previewData });
    } catch (error) {
        console.error('Error saving data:', error);
    }
}

// Update UI with current data
function updateUI() {
    // Thumbnail
    if (previewData.thumbnail) {
        thumbnailPreview.src = previewData.thumbnail;
        thumbnailPreview.classList.add('visible');
        thumbnailPlaceholder.classList.add('hidden');
    } else {
        thumbnailPreview.classList.remove('visible');
        thumbnailPlaceholder.classList.remove('hidden');
    }

    // Avatar
    if (previewData.channelAvatar) {
        avatarPreview.src = previewData.channelAvatar;
        avatarPreview.classList.add('visible');
        avatarPlaceholder.classList.add('hidden');
    } else {
        avatarPreview.classList.remove('visible');
        avatarPlaceholder.classList.remove('hidden');
    }

    // Text fields
    videoTitle.value = previewData.title || '';
    channelName.value = previewData.channelName || '';
    videoMetadata.value = previewData.metadata || '';
}

// Setup all event listeners
function setupEventListeners() {
    // Thumbnail upload
    setupImageUpload(thumbnailDropZone, thumbnailInput, (base64) => {
        previewData.thumbnail = base64;
        thumbnailPreview.src = base64;
        thumbnailPreview.classList.add('visible');
        thumbnailPlaceholder.classList.add('hidden');
        saveData();
    });

    // Avatar upload
    setupImageUpload(avatarDropZone, avatarInput, (base64) => {
        previewData.channelAvatar = base64;
        avatarPreview.src = base64;
        avatarPreview.classList.add('visible');
        avatarPlaceholder.classList.add('hidden');
        saveData();
    });

    // Text field changes
    videoTitle.addEventListener('input', () => {
        previewData.title = videoTitle.value;
        saveData();
    });

    channelName.addEventListener('input', () => {
        previewData.channelName = channelName.value;
        saveData();
    });

    // Select from page button
    selectFromPageBtn.addEventListener('click', startSelection);

    // Inject preview button
    injectPreviewBtn.addEventListener('click', injectPreview);

    // Clear data button
    clearDataBtn.addEventListener('click', clearAllData);
}

// Setup image upload for a drop zone
function setupImageUpload(dropZone, input, onUpload) {
    // Click to upload
    dropZone.addEventListener('click', () => input.click());

    // File input change
    input.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) handleImageFile(file, onUpload);
    });

    // Drag and drop
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('dragover');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        const file = e.dataTransfer.files[0];
        if (file && file.type.startsWith('image/')) {
            handleImageFile(file, onUpload);
        }
    });
}

// Handle image file - convert to base64
function handleImageFile(file, onUpload) {
    const reader = new FileReader();
    reader.onload = (e) => {
        onUpload(e.target.result);
    };
    reader.readAsDataURL(file);
}

// Start selection mode on the page
async function startSelection() {
    try {
        // Get the active tab
        const tab = await getActiveTab();

        if (!tab || !isYouTubeUrl(tab.url)) {
            showStatus('Please navigate to YouTube first', 'error');
            return;
        }

        // Send message to content script to start selection
        selectFromPageBtn.classList.add('active');
        selectFromPageBtn.textContent = 'Click a video...';

        // Try to send message, inject script if needed
        sendSelectionMessage(tab.id, async (success) => {
            if (!success) {
                // Content script not present, inject it first
                try {
                    await chrome.scripting.executeScript({
                        target: { tabId: tab.id },
                        files: ['content.js']
                    });
                    await chrome.scripting.insertCSS({
                        target: { tabId: tab.id },
                        files: ['content.css']
                    });
                    // Retry after injection
                    setTimeout(() => {
                        sendSelectionMessage(tab.id, (retrySuccess) => {
                            if (!retrySuccess) {
                                showStatus('Error: Refresh the YouTube page', 'error');
                                clearSelectionMessageListener();
                                resetSelectButton();
                            }
                        });
                    }, 300);
                } catch (scriptError) {
                    console.error('Script injection error:', scriptError);
                    showStatus('Error: Refresh the YouTube page', 'error');
                    clearSelectionMessageListener();
                    resetSelectButton();
                }
            }
        });

        // Keep only one active selection listener.
        clearSelectionMessageListener();

        // Listen for selection result
        selectionMessageListener = function listener(message) {
            if (message.action === 'videoSelected') {
                clearSelectionMessageListener();

                // Update preview data with extracted info
                previewData.thumbnail = message.data.thumbnail || previewData.thumbnail;
                previewData.title = message.data.title || previewData.title;
                previewData.channelAvatar = message.data.channelAvatar || previewData.channelAvatar;
                previewData.channelName = message.data.channelName || previewData.channelName;
                previewData.metadata = message.data.metadata || previewData.metadata;

                updateUI();
                saveData();
                resetSelectButton();
                showStatus('Video data extracted!', 'success');
            } else if (message.action === 'selectionCancelled') {
                clearSelectionMessageListener();
                resetSelectButton();
            }
        };
        chrome.runtime.onMessage.addListener(selectionMessageListener);
    } catch (error) {
        console.error('Error starting selection:', error);
        clearSelectionMessageListener();
        showStatus('Error starting selection', 'error');
        resetSelectButton();
    }
}

// Helper to send selection message
function sendSelectionMessage(tabId, callback) {
    chrome.tabs.sendMessage(tabId, { action: 'startSelection' }, (response) => {
        if (chrome.runtime.lastError) {
            console.error('Error:', chrome.runtime.lastError);
            callback(false);
        } else {
            callback(true);
        }
    });
}

// Reset select button to original state
function resetSelectButton() {
    selectFromPageBtn.classList.remove('active');
    selectFromPageBtn.innerHTML = `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <circle cx="11" cy="11" r="8"/>
      <path d="M21 21l-4.35-4.35"/>
    </svg>
    Select from Page
  `;
}

// Inject preview into the page
async function injectPreview() {
    try {
        const tab = await getActiveTab();

        if (!tab || !isYouTubeUrl(tab.url)) {
            showStatus('Please navigate to YouTube first', 'error');
            return;
        }

        if (!previewData.thumbnail && !previewData.title) {
            showStatus('Add a thumbnail or title first', 'error');
            return;
        }

        // Try to send message to content script
        sendInjectMessage(tab.id, previewData, async (success, error) => {
            if (success) {
                showStatus('Preview injected!', 'success');
            } else if (error === 'NO_CONTENT_SCRIPT') {
                // Content script not present, inject it first
                showStatus('Injecting script...', 'info');
                try {
                    await chrome.scripting.executeScript({
                        target: { tabId: tab.id },
                        files: ['content.js']
                    });
                    await chrome.scripting.insertCSS({
                        target: { tabId: tab.id },
                        files: ['content.css']
                    });
                    // Wait a bit for script to initialize
                    setTimeout(() => {
                        sendInjectMessage(tab.id, previewData, (retrySuccess, retryError) => {
                            if (retrySuccess) {
                                showStatus('Preview injected!', 'success');
                            } else {
                                showStatus(retryError || 'Failed to inject preview', 'error');
                            }
                        });
                    }, 300);
                } catch (scriptError) {
                    console.error('Script injection error:', scriptError);
                    showStatus('Error: Refresh the YouTube page', 'error');
                }
            } else {
                showStatus(error || 'Failed to inject preview', 'error');
            }
        });
    } catch (error) {
        console.error('Error injecting preview:', error);
        showStatus('Error injecting preview', 'error');
    }
}

// Helper to send inject message
function sendInjectMessage(tabId, data, callback) {
    chrome.tabs.sendMessage(tabId, {
        action: 'injectPreview',
        data: data
    }, (response) => {
        if (chrome.runtime.lastError) {
            console.error('Error:', chrome.runtime.lastError);
            callback(false, 'NO_CONTENT_SCRIPT');
        } else if (response && response.success) {
            callback(true);
        } else {
            callback(false, response?.error);
        }
    });
}

// Clear all saved data
async function clearAllData() {
    previewData = {
        thumbnail: '',
        title: '',
        channelAvatar: '',
        channelName: '',
        metadata: ''
    };

    await saveData();
    updateUI();
    showStatus('Data cleared', 'success');
}

// Show status message
function showStatus(message, type = 'info') {
    // Remove existing status
    const existing = document.querySelector('.status-message');
    if (existing) existing.remove();

    const status = document.createElement('div');
    status.className = `status-message ${type}`;
    status.textContent = message;
    document.body.appendChild(status);

    // Show
    requestAnimationFrame(() => {
        status.classList.add('visible');
    });

    // Hide after delay
    setTimeout(() => {
        status.classList.remove('visible');
        setTimeout(() => status.remove(), 300);
    }, 2000);
}
