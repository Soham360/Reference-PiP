export function cropGeometry(region, screenshotWidth, screenshotHeight) {
  const { left, top, width, height, viewportWidth, viewportHeight } = region;
  const dimensions = [width, height, viewportWidth, viewportHeight, screenshotWidth, screenshotHeight];
  if (!dimensions.every((value) => Number.isFinite(value) && value > 0)
      || !Number.isFinite(left) || !Number.isFinite(top)) {
    throw new Error("Invalid selection size");
  }
  const scaleX = screenshotWidth / viewportWidth;
  const scaleY = screenshotHeight / viewportHeight;
  const x = Math.max(0, Math.floor(left * scaleX));
  const y = Math.max(0, Math.floor(top * scaleY));
  const w = Math.min(screenshotWidth, Math.ceil((left + width) * scaleX)) - x;
  const h = Math.min(screenshotHeight, Math.ceil((top + height) * scaleY)) - y;
  if (w <= 0 || h <= 0) throw new Error("Selection is outside the screenshot");
  const scale = Math.min(1, 3200 / Math.max(w, h));
  return { x, y, w, h, outputWidth: Math.max(1, Math.round(w * scale)),
    outputHeight: Math.max(1, Math.round(h * scale)) };
}

export async function cropScreenshot(screenshot, region) {
  const bitmap = await createImageBitmap(await (await fetch(screenshot)).blob());
  try {
    const { x, y, w, h, outputWidth, outputHeight } = cropGeometry(region, bitmap.width, bitmap.height);
    const canvas = new OffscreenCanvas(outputWidth, outputHeight);
    canvas.getContext("2d").drawImage(bitmap, x, y, w, h, 0, 0, outputWidth, outputHeight);
    const png = await canvas.convertToBlob({ type: "image/png" });
    if (png.size > 12 * 1024 * 1024) throw new Error("Select a smaller reference");
    const bytes = new Uint8Array(await png.arrayBuffer());
    // Multiples of three keep base64 padding confined to the final chunk.
    const chunkSize = 24 * 1024;
    let encoded = "";
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      encoded += btoa(String.fromCharCode(...bytes.subarray(offset, offset + chunkSize)));
    }
    return encoded;
  } finally {
    bitmap.close();
  }
}
