import { cropScreenshot } from "./crop.js";
import { selectRegion, viewportAfterPaint } from "./select.js";

const nativeHost = "com.referencepip.viewer";
const defaultTitle = "Pin reference";
let pending;
let port;
let viewerTabId;

function report(tabId, badge, title) {
  return Promise.allSettled([
    chrome.action.setBadgeText({ tabId, text: badge }),
    chrome.action.setTitle({ tabId, title }),
  ]);
}

function viewerConnection() {
  if (!port) {
    const connection = chrome.runtime.connectNative(nativeHost);
    port = connection;
    connection.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError;
      if (port === connection) port = undefined;
      if (error && viewerTabId !== undefined) {
        void report(viewerTabId, "ERR", error.message);
      }
    });
    connection.onMessage.addListener((message) => {
      if (message.error) void report(viewerTabId, "ERR", message.error);
    });
  }
  return port;
}

chrome.tabs.onActivated.addListener(({ windowId }) => {
  if (pending?.windowId === windowId) pending.cancelled = true;
});
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (pending?.id === tabId && change.status === "loading") pending.cancelled = true;
});
chrome.tabs.onRemoved.addListener((tabId) => {
  if (pending?.id === tabId) pending.cancelled = true;
});

chrome.action.onClicked.addListener(async (tab) => {
  if (pending || tab.id === undefined) return;
  const request = { id: tab.id, windowId: tab.windowId, cancelled: false };
  pending = request;
  const target = { tabId: tab.id };
  try {
    await report(tab.id, "", defaultTitle);
    const [selection] = await chrome.scripting.executeScript({ target, func: selectRegion });
    const region = selection?.result;
    if (!region || request.cancelled) return;
    const [paint] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, documentIds: [selection.documentId] }, func: viewportAfterPaint,
    });
    const expectedViewport = [region.viewportWidth, region.viewportHeight, region.scrollLeft, region.scrollTop];
    if (!expectedViewport.every((value, index) => paint?.result?.[index] === value)) {
      if (request.cancelled) return;
      throw new Error("The page moved or changed size. Select the reference again.");
    }
    const current = await chrome.tabs.get(tab.id);
    if (!current.active || current.windowId !== tab.windowId || request.cancelled) return;
    const screenshot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
    if (request.cancelled) return;
    const png = await cropScreenshot(screenshot, region);
    if (request.cancelled) return;
    const connection = viewerConnection();
    viewerTabId = tab.id;
    connection.postMessage({ png });
  } catch (error) {
    if (!request.cancelled) {
      await report(tab.id, "ERR", error.message || "Could not pin this page");
    }
  } finally {
    pending = undefined;
  }
});
