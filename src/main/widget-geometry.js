// Electron's screen API, BrowserWindow bounds and CSS sizes are all in DIP.
// Keep the padding transparent and match each mode's CSS corner radius.
const WIDGET_PADDING = 24;
const WIDGET_CONTENT = {
  idle: { width: 224, height: 44, radius: 22 },
  class: { width: 468, height: 78, radius: 28 },
  break: { width: 392, height: 68, radius: 24 },
  alert: { width: 544, height: 146, radius: 32 },
  peek: { width: 512, height: 128, radius: 30 }
};

const WIDGET_WINDOW = {
  width: Math.max(...Object.values(WIDGET_CONTENT).map((size) => size.width)) + 2 * WIDGET_PADDING,
  height: Math.max(...Object.values(WIDGET_CONTENT).map((size) => size.height)) + 2 * WIDGET_PADDING
};

function widgetBounds(workArea, previous) {
  const { width, height } = WIDGET_WINDOW;
  const centerX = workArea.x + Math.round((workArea.width - width) / 2);
  const top = workArea.y - WIDGET_PADDING;
  let x = centerX;
  let y = top;
  if (previous) {
    // Keep the largest visible state reachable, not just the compact island.
    // The shadow padding may extend past the monitor, including negative X/Y.
    const left = workArea.x - WIDGET_PADDING;
    const right = workArea.x + workArea.width - width + WIDGET_PADDING;
    const bottom = workArea.y + workArea.height - height + WIDGET_PADDING;
    if (right >= left) x = Math.max(left, Math.min(right, Math.round(previous.x)));
    y = Math.max(top, Math.min(bottom, Math.round(previous.y)));
  }
  return { x, y, width, height };
}

function containsWidget(bounds, point, mode) {
  const { width, height, radius } = Object.hasOwn(WIDGET_CONTENT, mode) ? WIDGET_CONTENT[mode] : WIDGET_CONTENT.idle;
  const x = point.x - bounds.x - (bounds.width - width) / 2;
  const y = point.y - bounds.y - WIDGET_PADDING;
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  // Distance from the inner rectangle: the transparent round corners must
  // pass through clicks just like the larger transparent window margins.
  const dx = Math.max(radius - x, x - width + radius, 0);
  const dy = Math.max(radius - y, y - height + radius, 0);
  return dx * dx + dy * dy <= radius * radius;
}

module.exports = { WIDGET_CONTENT, WIDGET_PADDING, WIDGET_WINDOW, widgetBounds, containsWidget };
