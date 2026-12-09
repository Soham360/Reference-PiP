// Brave copies this function into the page, so it must bring everything it needs.
export function selectRegion() {
  if (document.visibilityState !== "visible") return null;
  return new Promise((resolve) => {
    // One controller lets us remove every event listener when selection ends.
    const events = new AbortController();
    const timer = setTimeout(() => finish(null), 60_000);
    const host = document.createElement("div");
    host.style.cssText = "all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;display:block!important";
    // Keep the page’s styles from changing the selection box and hint.
    const shadow = host.attachShadow({ mode: "closed" });
    const surface = document.createElement("div");
    surface.style.cssText = "position:absolute;inset:0;cursor:crosshair;touch-action:none;user-select:none;background:#0003";
    const outline = document.createElement("div");
    outline.style.cssText = "position:absolute;border:2px solid white;box-sizing:border-box;pointer-events:none";
    outline.hidden = true;
    const hint = document.createElement("div");
    hint.textContent = "Drag to pin a reference · Esc to cancel";
    hint.style.cssText = "position:absolute;top:12px;left:50%;transform:translateX(-50%);background:#181818;color:#fff;padding:8px 12px;border-radius:6px;font:14px system-ui;pointer-events:none";
    surface.append(outline, hint);
    shadow.append(surface);
    document.documentElement.append(host);
    // Put the picker above fullscreen embeds and dialogs.
    if (typeof host.showPopover === "function") {
      host.popover = "manual";
      host.showPopover();
    }
    let start;
    const listen = (target, name, callback) => target.addEventListener(name, callback, {
      signal: events.signal, capture: true,
    });
    const finish = (region) => {
      clearTimeout(timer);
      events.abort();
      host.remove();
      resolve(region);
    };
    // Measure from the top-left corner even if the user drags up or left.
    const rect = (event) => {
      const x = Math.max(0, Math.min(innerWidth, event.clientX));
      const y = Math.max(0, Math.min(innerHeight, event.clientY));
      return {
        left: Math.min(start.x, x), top: Math.min(start.y, y),
        width: Math.abs(x - start.x), height: Math.abs(y - start.y),
        viewportWidth: innerWidth, viewportHeight: innerHeight,
        scrollLeft: scrollX, scrollTop: scrollY,
      };
    };
    listen(surface, "pointerdown", (event) => {
      if (event.button !== 0 || start) return;
      event.preventDefault();
      outline.hidden = true;
      hint.textContent = "Drag to pin a reference · Esc to cancel";
      start = { x: event.clientX, y: event.clientY, id: event.pointerId };
      // Keep tracking the drag if the pointer leaves the overlay.
      surface.setPointerCapture(event.pointerId);
    });
    listen(surface, "pointermove", (event) => {
      if (start?.id !== event.pointerId) return;
      const { left, top, width, height } = rect(event);
      outline.hidden = false;
      Object.assign(outline.style, {
        left: left + "px", top: top + "px", width: width + "px", height: height + "px",
      });
    });
    listen(surface, "pointerup", (event) => {
      if (start?.id !== event.pointerId) return;
      const region = rect(event);
      start = undefined;
      if (region.width >= 8 && region.height >= 8) {
        finish(region);
      } else {
        outline.hidden = true;
        hint.textContent = "Drag a larger box · Esc to cancel";
      }
    });
    for (const name of ["pointercancel", "lostpointercapture"]) {
      listen(surface, name, (event) => {
        if (start?.id === event.pointerId) finish(null);
      });
    }
    // If the page moves or disappears, the box may no longer cover the same content.
    for (const name of ["resize", "pagehide"]) {
      listen(window, name, () => finish(null));
    }
    // A blur inside the page can happen when a text field loses focus.
    listen(window, "scroll", (event) => {
      if (start && (event.target === document || event.target === window)) finish(null);
    });
    if (visualViewport) {
      listen(visualViewport, "resize", () => finish(null));
      listen(visualViewport, "scroll", () => { if (start) finish(null); });
    }
    listen(document, "visibilitychange", () => {
      if (document.visibilityState !== "visible") finish(null);
    });
    listen(window, "keydown", (event) => {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      event.preventDefault();
      finish(null);
    });
  });
}

export function viewportAfterPaint() {
  return new Promise((resolve) => {
    // Wait for the browser to redraw the page without the selection box.
    const timer = setTimeout(() => resolve(null), 1000);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      clearTimeout(timer);
      resolve(document.visibilityState === "visible" ? [innerWidth, innerHeight, scrollX, scrollY] : null);
    }));
  });
}
