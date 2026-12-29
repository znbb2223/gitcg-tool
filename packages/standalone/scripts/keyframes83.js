// Chromium 83 rejects keyframes with implicit start/end property values.
// Keep the native path on engines supporting partial keyframes.
(() => {
  const animate = Element.prototype.animate;
  try {
    new KeyframeEffect(null, [{ opacity: 0, offset: 0.5 }], 1);
    return;
  } catch (error) {
    if (error.name !== 'NotSupportedError') throw error;
  }
  Element.prototype.animate = function (frames, options) {
    if (!Array.isArray(frames) || !frames.length) return animate.call(this, frames, options);
    const keys = new Set(frames.flatMap(frame => Object.keys(frame)));
    for (const key of ['offset', 'easing', 'composite']) keys.delete(key);
    const copy = frames.map(frame => ({...frame}));
    if (copy[0].offset > 0 || (copy.length === 1 && copy[0].offset == null)) copy.unshift({offset: 0});
    if ((copy[copy.length - 1].offset ?? 1) < 1) copy.push({offset: 1});
    const style = getComputedStyle(this);
    for (const frame of [copy[0], copy[copy.length - 1]]) {
      for (const key of keys) {
        if (!(key in frame)) frame[key] = style[key] || style.getPropertyValue(key);
      }
    }
    return animate.call(this, copy, options);
  };
})();
