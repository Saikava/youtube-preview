// YouTube Video Preview - Content Script

// State
let isSelectionMode = false;
let hoveredElement = null;
let previouslyInjectedCard = null;
let previousCardOriginalData = null;
const SUPPORTED_CARD_SELECTOR = 'ytd-rich-item-renderer, yt-lockup-view-model';
// Listen for messages from side panel
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'startSelection') {
        startSelectionMode();
        sendResponse({ success: true });
    } else if (message.action === 'injectPreview') {
        const result = injectPreview(message.data);
        sendResponse(result);
    }
    return true; // Keep message channel open for async response
});

// Start selection mode
function startSelectionMode() {
    isSelectionMode = true;
    document.body.classList.add('yt-preview-selection-mode');

    // Add event listeners
    document.addEventListener('mouseover', handleMouseOver);
    document.addEventListener('mouseout', handleMouseOut);
    document.addEventListener('click', handleClick, true);
    document.addEventListener('keydown', handleKeyDown);
}

// Stop selection mode
function stopSelectionMode() {
    isSelectionMode = false;
    document.body.classList.remove('yt-preview-selection-mode');

    // Remove highlight from any hovered element
    if (hoveredElement) {
        hoveredElement.classList.remove('yt-preview-highlight');
        hoveredElement = null;
    }

    // Remove event listeners
    document.removeEventListener('mouseover', handleMouseOver);
    document.removeEventListener('mouseout', handleMouseOut);
    document.removeEventListener('click', handleClick, true);
    document.removeEventListener('keydown', handleKeyDown);
}

// Handle mouse over - highlight video cards
function handleMouseOver(e) {
    if (!isSelectionMode) return;

    const videoCard = findVideoCard(e.target);
    if (videoCard && videoCard !== hoveredElement) {
        // Remove highlight from previous element
        if (hoveredElement) {
            hoveredElement.classList.remove('yt-preview-highlight');
        }
        // Add highlight to new element
        videoCard.classList.add('yt-preview-highlight');
        hoveredElement = videoCard;
    }
}

// Handle mouse out
function handleMouseOut(e) {
    if (!isSelectionMode) return;

    const videoCard = findVideoCard(e.target);
    if (videoCard && !videoCard.contains(e.relatedTarget)) {
        videoCard.classList.remove('yt-preview-highlight');
        if (hoveredElement === videoCard) {
            hoveredElement = null;
        }
    }
}

// Handle click - extract video data
function handleClick(e) {
    if (!isSelectionMode) return;

    const videoCard = findVideoCard(e.target);
    if (videoCard) {
        e.preventDefault();
        e.stopPropagation();

        const videoData = extractVideoData(videoCard);

        // Send data back to side panel
        chrome.runtime.sendMessage({
            action: 'videoSelected',
            data: videoData
        });

        stopSelectionMode();
    }
}

// Handle Escape key to cancel selection
function handleKeyDown(e) {
    if (e.key === 'Escape' && isSelectionMode) {
        chrome.runtime.sendMessage({ action: 'selectionCancelled' });
        stopSelectionMode();
    }
}

// Find the closest video card element
function findVideoCard(element) {
    return element.closest(SUPPORTED_CARD_SELECTOR);
}

function isMetadataDelimiterNode(node) {
    if (!node) return false;
    if (node.classList?.contains('yt-content-metadata-view-model__delimiter')) return true;
    const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    return /^[•·|]+$/.test(text);
}

function filterMetadataTextTargets(nodes) {
    return Array.from(nodes).filter((node) => {
        if (node.closest('a')) return false;
        return !isMetadataDelimiterNode(node);
    });
}

function getChannelTextTarget(card) {
    const directChannelSelectors = [
        '#channel-name a',
        '#channel-name #text',
        'yt-content-metadata-view-model a[href*="/@"]'
    ];

    for (const selector of directChannelSelectors) {
        const match = card.querySelector(selector);
        if (match) {
            return match;
        }
    }

    const lockupMetadata = card.querySelector('yt-content-metadata-view-model');
    if (!lockupMetadata) {
        return null;
    }

    const metadataRows = Array.from(lockupMetadata.querySelectorAll('.yt-content-metadata-view-model__metadata-row'));
    const channelRows = metadataRows.filter((row) => !row.querySelector('.yt-content-metadata-view-model__delimiter, [class*="delimiter"]'));

    for (const row of channelRows) {
        const target = row.querySelector('.yt-content-metadata-view-model__metadata-text, span, yt-formatted-string');
        if (target && !isMetadataDelimiterNode(target)) {
            return target;
        }
    }

    return null;
}

function findFirstBySelectors(root, selectors) {
    for (const selector of selectors) {
        const match = root.querySelector(selector);
        if (match) {
            return match;
        }
    }
    return null;
}

function getChannelAvatarTarget(card) {
    const avatarSelectors = [
        '#avatar img',
        '#channel-info img',
        'yt-avatar-shape img',
        'yt-lockup-metadata-view-model img',
        '#channel-thumbnail img'
    ];

    const inCard = findFirstBySelectors(card, avatarSelectors);
    if (inCard) {
        return inCard;
    }

    const parentShelf = card.closest('ytd-shelf-renderer');
    if (!parentShelf) {
        return null;
    }

    return findFirstBySelectors(parentShelf, avatarSelectors);
}

function getMetadataTextTargets(card) {
    const legacyTargets = filterMetadataTextTargets(
        card.querySelectorAll('#metadata-line span, #metadata span')
    );
    if (legacyTargets.length) {
        return legacyTargets;
    }

    const lockupMetadata = card.querySelector('yt-content-metadata-view-model');
    if (!lockupMetadata) {
        return [];
    }

    const inlineTargets = filterMetadataTextTargets(
        lockupMetadata.querySelectorAll('.inline-metadata-item')
    );
    if (inlineTargets.length) {
        return inlineTargets;
    }

    const metadataRows = Array.from(lockupMetadata.querySelectorAll('.yt-content-metadata-view-model__metadata-row'));
    const rowsWithDelimiter = metadataRows.filter((row) => row.querySelector('.yt-content-metadata-view-model__delimiter, [class*="delimiter"]'));
    if (rowsWithDelimiter.length) {
        const rowTargets = rowsWithDelimiter.flatMap((row) => Array.from(
            row.querySelectorAll('.yt-content-metadata-view-model__metadata-text, span, yt-formatted-string')
        ));
        const filteredRowTargets = filterMetadataTextTargets(rowTargets);
        if (filteredRowTargets.length) {
            return filteredRowTargets;
        }
    }

    return filterMetadataTextTargets(
        lockupMetadata.querySelectorAll('.yt-content-metadata-view-model__metadata-text, span, yt-formatted-string')
    );
}

function parseMetadataParts(metadataText) {
    if (!metadataText) return [];
    return metadataText
        .split(/\s*[•·|]\s*/)
        .map((part) => part.trim())
        .filter(Boolean);
}

// Extract video data from a card
function extractVideoData(card) {
    const data = {
        thumbnail: '',
        title: '',
        channelAvatar: '',
        channelName: '',
        metadata: ''
    };

    try {
        // Extract thumbnail (try multiple selectors for different page layouts)
        const thumbnailImg = card.querySelector('#thumbnail img, ytd-thumbnail img, yt-thumbnail-view-model img');
        if (thumbnailImg && thumbnailImg.src) {
            data.thumbnail = thumbnailImg.src;
        }

        // Extract title (try multiple selectors for different page layouts)
        const titleElement = card.querySelector('#video-title, .yt-lockup-metadata-view-model__title span');
        if (titleElement) {
            data.title = titleElement.textContent?.trim() || titleElement.title || '';
        }

        // Extract channel avatar from supported card variants, with shelf fallback.
        const avatarImg = getChannelAvatarTarget(card);
        if (avatarImg && avatarImg.src) {
            data.channelAvatar = avatarImg.src;
        }

        // Extract channel name (try multiple selectors for different page layouts)
        const channelElement = getChannelTextTarget(card);
        if (channelElement) {
            data.channelName = channelElement.textContent?.trim() || '';
        }

        // Extract metadata (views, time ago)
        const metadataParts = [];
        const metadataPartSet = new Set();
        const metadataNodes = getMetadataTextTargets(card);

        metadataNodes.forEach((node) => {
            const rawText = node.textContent || '';
            const normalizedText = rawText
                .replace(/\s+/g, ' ')
                .replace(/^[•·|]\s*/, '')
                .replace(/\s*[•·|]$/, '')
                .trim();

            if (!normalizedText || normalizedText === data.channelName) {
                return;
            }

            if (!metadataPartSet.has(normalizedText)) {
                metadataPartSet.add(normalizedText);
                metadataParts.push(normalizedText);
            }
        });

        data.metadata = metadataParts.join(' • ');

    } catch (error) {
        console.error('Error extracting video data:', error);
    }

    return data;
}

// Capture original state from a card so revert logic can restore empty values
function captureCardState(card) {
    const thumbnailImg = card.querySelector('#thumbnail img, ytd-thumbnail img, yt-thumbnail-view-model img');
    const thumbnailContainer = card.querySelector('#thumbnail, ytd-thumbnail, yt-thumbnail-view-model, a.yt-lockup-view-model__content-image');
    const titleElement = card.querySelector('#video-title, .yt-lockup-metadata-view-model__title span');
    const titleTarget = titleElement ? (titleElement.closest('a') || titleElement) : null;
    const avatarImg = getChannelAvatarTarget(card);
    const channelElement = getChannelTextTarget(card);
    const metadataTargets = getMetadataTextTargets(card);

    return {
        thumbnail: thumbnailImg ? thumbnailImg.src : null,
        thumbnailSrcset: thumbnailImg ? thumbnailImg.getAttribute('srcset') : null,
        thumbnailContainerStyle: thumbnailContainer ? thumbnailContainer.getAttribute('style') : null,
        title: titleElement ? titleElement.textContent || '' : null,
        titleAttribute: titleTarget ? titleTarget.getAttribute('title') : null,
        channelAvatar: avatarImg ? avatarImg.src : null,
        channelAvatarSrcset: avatarImg ? avatarImg.getAttribute('srcset') : null,
        channelName: channelElement ? channelElement.textContent || '' : null,
        metadataParts: metadataTargets.map((node) => node.textContent || '')
    };
}

function isCardFullyVisible(card) {
    const rect = card.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return false;

    const style = window.getComputedStyle(card);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') {
        return false;
    }

    const withinViewport =
        rect.top >= 0 &&
        rect.left >= 0 &&
        rect.bottom <= window.innerHeight &&
        rect.right <= window.innerWidth;
    if (!withinViewport) return false;

    // Ensure the card is actually paintable/hit-testable at its center.
    const centerX = rect.left + (rect.width / 2);
    const centerY = rect.top + (rect.height / 2);
    const elementAtCenter = document.elementFromPoint(centerX, centerY);
    if (!elementAtCenter) return false;

    return card.contains(elementAtCenter) || elementAtCenter.contains(card);
}

// Inject preview into the page
function injectPreview(previewData) {
    try {
        // Revert any previous injection first
        revertPreviousInjection();

        // Find supported current YouTube card containers.
        const allCards = document.querySelectorAll(SUPPORTED_CARD_SELECTOR);

        if (!allCards.length) {
            return { success: false, error: 'No supported video cards found on page' };
        }

        // Find all cards that are FULLY visible in the viewport, excluding previously injected card
        const fullyVisibleCards = [];
        for (const card of allCards) {
            if (isCardFullyVisible(card)) {
                fullyVisibleCards.push(card);
            }
        }

        if (!fullyVisibleCards.length) {
            return { success: false, error: 'No fully visible video cards found on page' };
        }

        // Prefer a different visible card than last time, but allow same card if it is the only visible one.
        const preferredCards = fullyVisibleCards.filter((card) => card !== previouslyInjectedCard);
        const candidateCards = preferredCards.length ? preferredCards : fullyVisibleCards;
        const randomIndex = Math.floor(Math.random() * candidateCards.length);
        const videoCard = candidateCards[randomIndex];

        // Store original card state before modifying so we can revert exactly
        previousCardOriginalData = captureCardState(videoCard);
        previouslyInjectedCard = videoCard;

        // Mark card as our preview
        videoCard.classList.add('yt-preview-injected');

        // Update thumbnail (try multiple selectors for different page layouts)
        if (previewData.thumbnail) {
            const thumbnailImg = videoCard.querySelector('#thumbnail img, ytd-thumbnail img, yt-thumbnail-view-model img');
            if (thumbnailImg) {
                thumbnailImg.src = previewData.thumbnail;
                // Also update srcset to prevent YouTube from reverting
                thumbnailImg.srcset = '';
            }
        }

        // Update title (try multiple selectors for different page layouts)
        if (previewData.title) {
            const titleElement = videoCard.querySelector('#video-title, .yt-lockup-metadata-view-model__title span');
            if (titleElement) {
                titleElement.textContent = previewData.title;
                if (titleElement.closest('a')) {
                    titleElement.closest('a').title = previewData.title;
                } else {
                    titleElement.title = previewData.title;
                }
            }
        }

        // Update channel avatar (try multiple selectors for different page layouts)
        if (previewData.channelAvatar) {
            const avatarImg = getChannelAvatarTarget(videoCard);
            if (avatarImg) {
                avatarImg.src = previewData.channelAvatar;
                avatarImg.srcset = '';
            }
        }

        // Update channel name (try multiple selectors for different page layouts)
        if (previewData.channelName) {
            const channelElement = getChannelTextTarget(videoCard);
            if (channelElement) {
                channelElement.textContent = previewData.channelName;
            }
        }

        // Update metadata (views, time ago) on supported metadata containers
        if (previewData.metadata) {
            const metadataTargets = getMetadataTextTargets(videoCard);
            const metadataParts = parseMetadataParts(previewData.metadata);
            metadataTargets.forEach((node, index) => {
                node.textContent = metadataParts[index] || (index === 0 ? previewData.metadata.trim() : '');
            });
        }

        // Add visual indicator that this is a preview (auto-removes after 2 seconds)
        addPreviewBadge(videoCard);

        return { success: true };
    } catch (error) {
        console.error('Error injecting preview:', error);
        return { success: false, error: error.message };
    }
}

// Revert the previously injected card to its original state
function revertPreviousInjection() {
    if (!previouslyInjectedCard || !previousCardOriginalData) return;

    try {
        // Remove injected class
        previouslyInjectedCard.classList.remove('yt-preview-injected');

        // Remove badge
        const badge = previouslyInjectedCard.querySelector('.yt-preview-badge');
        if (badge) badge.remove();

        // Restore original thumbnail (try multiple selectors for different page layouts)
        if (previousCardOriginalData.thumbnail !== null) {
            const thumbnailImg = previouslyInjectedCard.querySelector('#thumbnail img, ytd-thumbnail img, yt-thumbnail-view-model img');
            if (thumbnailImg) {
                thumbnailImg.src = previousCardOriginalData.thumbnail;
                if (previousCardOriginalData.thumbnailSrcset !== null) {
                    thumbnailImg.setAttribute('srcset', previousCardOriginalData.thumbnailSrcset);
                } else {
                    thumbnailImg.removeAttribute('srcset');
                }
            }
        }
        if (Object.prototype.hasOwnProperty.call(previousCardOriginalData, 'thumbnailContainerStyle')) {
            const thumbnailContainer = previouslyInjectedCard.querySelector('#thumbnail, ytd-thumbnail, yt-thumbnail-view-model, a.yt-lockup-view-model__content-image');
            if (thumbnailContainer) {
                if (previousCardOriginalData.thumbnailContainerStyle === null) {
                    thumbnailContainer.removeAttribute('style');
                } else {
                    thumbnailContainer.setAttribute('style', previousCardOriginalData.thumbnailContainerStyle);
                }
            }
        }

        // Restore original title (try multiple selectors for different page layouts)
        if (previousCardOriginalData.title !== null) {
            const titleElement = previouslyInjectedCard.querySelector('#video-title, .yt-lockup-metadata-view-model__title span');
            if (titleElement) {
                titleElement.textContent = previousCardOriginalData.title;
                const titleTarget = titleElement.closest('a') || titleElement;
                if (previousCardOriginalData.titleAttribute !== null) {
                    titleTarget.setAttribute('title', previousCardOriginalData.titleAttribute);
                } else {
                    titleTarget.removeAttribute('title');
                }
            }
        }

        // Restore original channel avatar (try multiple selectors for different page layouts)
        if (previousCardOriginalData.channelAvatar !== null) {
            const avatarImg = getChannelAvatarTarget(previouslyInjectedCard);
            if (avatarImg) {
                avatarImg.src = previousCardOriginalData.channelAvatar;
                if (previousCardOriginalData.channelAvatarSrcset !== null) {
                    avatarImg.setAttribute('srcset', previousCardOriginalData.channelAvatarSrcset);
                } else {
                    avatarImg.removeAttribute('srcset');
                }
            }
        }

        // Restore original channel name (try multiple selectors for different page layouts)
        if (previousCardOriginalData.channelName !== null) {
            const channelElement = getChannelTextTarget(previouslyInjectedCard);
            if (channelElement) {
                channelElement.textContent = previousCardOriginalData.channelName;
            }
        }

        // Restore original metadata (views, time ago)
        if (Array.isArray(previousCardOriginalData.metadataParts)) {
            const metadataTargets = getMetadataTextTargets(previouslyInjectedCard);
            metadataTargets.forEach((node, index) => {
                node.textContent = previousCardOriginalData.metadataParts[index] || '';
            });
        }
    } catch (error) {
        console.error('Error reverting previous injection:', error);
    }
}

// Add a small badge to indicate this is a preview
function addPreviewBadge(videoCard) {
    // Remove existing badge if any
    const existingBadge = videoCard.querySelector('.yt-preview-badge');
    if (existingBadge) existingBadge.remove();

    const badge = document.createElement('div');
    badge.className = 'yt-preview-badge';
    badge.textContent = 'PREVIEW';

    // Find thumbnail container (try multiple selectors for different page layouts)
    const thumbnail = videoCard.querySelector('#thumbnail, ytd-thumbnail, yt-thumbnail-view-model, a.yt-lockup-view-model__content-image');
    if (thumbnail) {
        thumbnail.style.position = 'relative';
        thumbnail.appendChild(badge);

        // Auto-remove badge and red border after 2 seconds
        setTimeout(() => {
            if (badge.parentNode) {
                badge.remove();
            }
            // Also remove the injected class to hide the red border
            videoCard.classList.remove('yt-preview-injected');
        }, 2000);
    }
}
