import assert from "node:assert/strict";
import test from "node:test";

// Let tests trigger browser events without launching Brave.
function event() {
  return { addListener(listener) { this.fire = listener; } };
}

test("capture targets the selected document, and stale selections never reach the viewer", async () => {
  const calls = [];
  const region = {
    left: 2, top: 4, width: 20, height: 20, viewportWidth: 100,
    viewportHeight: 100, scrollLeft: 0, scrollTop: 0,
  };
  const tab = { id: 1, windowId: 2, active: true };
  let scenario = "ok";
  const disconnect = event();
  const messages = event();
  globalThis.chrome = {
    action: {
      onClicked: event(),
      setBadgeText: async ({ text }) => calls.push(["badge", text]),
      setTitle: async () => {},
    },
    tabs: {
      onActivated: event(), onUpdated: event(), onRemoved: event(),
      get: async () => tab,
      captureVisibleTab: async (windowId) => {
        calls.push(["capture", windowId]);
        if (scenario === "tab switch") chrome.tabs.onActivated.fire({ tabId: 3, windowId });
        if (scenario === "same tab") chrome.tabs.onActivated.fire({ tabId: tab.id, windowId });
        return "data:image/png;base64,AA==";
      },
    },
    scripting: {
      executeScript: async ({ target, func }) => {
        if (func.name === "selectRegion") {
          return [{ documentId: "test-doc", result: scenario === "cancel" ? null : region }];
        }
        calls.push(["paint", target]);
        return [{ result: [100, 100, 0, scenario === "scroll" ? 20 : 0] }];
      },
    },
    runtime: {
      connectNative: (host) => {
        calls.push(["connect", host]);
        return {
          onDisconnect: disconnect, onMessage: messages,
          postMessage: (message) => calls.push(["post", message]),
        };
      },
    },
  };
  // Fake the image APIs so this test can focus on when the worker sends a crop.
  globalThis.createImageBitmap = async () => ({
    width: 100, height: 100, close: () => calls.push(["close bitmap"]),
  });
  globalThis.OffscreenCanvas = class {
    getContext() { return { drawImage() {} }; }
    async convertToBlob() { return new Blob([new Uint8Array([42])]); }
  };
  await import("../extension/worker.js");
  await chrome.action.onClicked.fire(tab);
  assert.deepEqual(calls, [
    ["badge", ""], ["paint", { tabId: 1, documentIds: ["test-doc"] }],
    ["capture", 2], ["close bitmap"], ["connect", "com.referencepip.viewer"],
    ["post", { png: "Kg==" }],
  ]);

  // A cancelled or stale selection should leave the current reference alone.
  for (scenario of ["cancel", "scroll", "tab switch"]) {
    calls.length = 0;
    await chrome.action.onClicked.fire(tab);
    assert.equal(calls.some(([name]) => name === "post"), false, scenario);
    assert.equal(calls.some(([name]) => name === "capture"), scenario === "tab switch");
  }

  scenario = "same tab";
  calls.length = 0;
  await chrome.action.onClicked.fire(tab);
  assert.equal(calls.some(([name]) => name === "connect"), false);
  assert.equal(calls.some(([name]) => name === "post"), true);
});
