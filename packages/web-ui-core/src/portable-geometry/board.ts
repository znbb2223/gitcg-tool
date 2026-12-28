/** Local board units, top-left origin. Adapted from the supplied row/gesture
 * policies, not client constants. Keep the preferred centre until an edge binds. */
export function rowSlot(
  count: number, index: number, width: number, step: number,
  left: number, right: number, center: number,
  selected: number | null = null, spread = 0,
) {
  if (!count) {
    return center - width / 2;
  }
  const room = Math.max(0, right - left - width);
  const extra = selected === null ? 0 : Math.min(spread, room / 2);
  const before = selected !== null && selected > 0 ? extra : 0;
  const after = selected !== null && selected < count - 1 ? extra : 0;
  const stride = count === 1 ? 0 : Math.min(step, (room - before - after) / (count - 1));
  const span = width + stride * (count - 1);
  const start = Math.max(left + before, Math.min(center - span / 2, right - after - span));
  return start + index * stride + (selected === null ? 0 : Math.sign(index - selected) * extra);
}

/** Inverse projection at a fixed Z. The browser rect already contains zoom,
 * wrapper scale, stretch and any host offset. Do not apply devicePixelRatio. */
export function localPoint(
  event: { clientX: number; clientY: number },
  rect: { left: number; top: number; width: number; height: number },
  width: number, height: number, rotation: number, depthRatio: number,
): [number, number] {
  const u = (event.clientX - rect.left) / rect.width - 0.5;
  const v = (event.clientY - rect.top) / rect.height - 0.5;
  const x = rotation === 90 ? v : rotation === 180 ? -u : rotation === 270 ? -v : u;
  const y = rotation === 90 ? -u : rotation === 180 ? -v : rotation === 270 ? u : v;
  return [width * (0.5 + x * depthRatio), height * (0.5 + y * depthRatio)];
}
