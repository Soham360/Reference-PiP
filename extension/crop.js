// Convert the box drawn on the page to pixel coordinates in the screenshot.
export function cropGeometry(region, screenshotWidth, screenshotHeight) {
  const { left, top, width, height, viewportWidth, viewportHeight } = region;
  const dimensions = [width, height, viewportWidth, viewportHeight, screenshotWidth, screenshotHeight];
  if (!dimensions.every((value) => Number.isFinite(value) && value > 0)
      || !Number.isFinite(left) || !Number.isFinite(top)) {
    throw new Error("Invalid selection size");
  }
  // A high-resolution screen can use several image pixels for one page pixel.
  const scaleX = screenshotWidth / viewportWidth;
  const scaleY = screenshotHeight / viewportHeight;
  // Round outward to keep the edges, then clip the box to the screenshot.
  const x = Math.max(0, Math.floor(left * scaleX));
  const y = Math.max(0, Math.floor(top * scaleY));
  const w = Math.min(screenshotWidth, Math.ceil((left + width) * scaleX)) - x;
  const h = Math.min(screenshotHeight, Math.ceil((top + height) * scaleY)) - y;
  if (w <= 0 || h <= 0) throw new Error("Selection is outside the screenshot");
  // Shrink large crops evenly so the image keeps its shape.
  const scale = Math.min(1, 3200 / Math.max(w, h));
  return { x, y, w, h, outputWidth: Math.max(1, Math.round(w * scale)),
    outputHeight: Math.max(1, Math.round(h * scale)) };
}

// The Mac viewer only receives the selected part of the screenshot.
export async function cropScreenshot(screenshot, region) {
  const bitmap = await createImageBitmap(await (await fetch(screenshot)).blob());
  try {
    const { x, y, w, h, outputWidth, outputHeight } = cropGeometry(region, bitmap.width, bitmap.height);
    const canvas = new OffscreenCanvas(outputWidth, outputHeight);
    canvas.getContext("2d").drawImage(bitmap, x, y, w, h, 0, 0, outputWidth, outputHeight);
    // PNG keeps small text and thin lines sharp.
    const png = await canvas.convertToBlob({ type: "image/png" });
    if (png.size > 12 * 1024 * 1024) throw new Error("Select a smaller reference");
    const bytes = new Uint8Array(await png.arrayBuffer());
    // Base64 turns image bytes into text the browser can send inside JSON.
    const chunkSize = 24 * 1024;
    let encoded = "";
    // Encode groups of three bytes so only the last chunk needs padding.
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      encoded += btoa(String.fromCharCode(...bytes.subarray(offset, offset + chunkSize)));
    }
    return encoded;
  } finally {
    // Release the full screenshot even if cropping fails.
    bitmap.close();
  }
}
