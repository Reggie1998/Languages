/*
 * Shared between the app (browser) and scripts/make-audio.js (Node):
 * how a piece of text maps to its audio file, and which texts get audio.
 */
(function (root) {
  // cyrb53: a small, fast 53-bit string hash. Stable file names for each text.
  function cyrb53(str, seed = 0) {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }

  /** File name (without extension) for a text: the same text always gets the same file. */
  function audioKey(text) {
    return cyrb53(String(text).normalize('NFC').trim());
  }

  /** Every text a course can play: words, example sentences and spoken lesson phrases. */
  function audioTexts(course) {
    const out = new Set();
    for (const w of course.words) {
      out.add(w.w);
      if (w.ex) out.add(w.ex);
    }
    for (const l of course.lessons) {
      if (l.table && l.table.say !== false) l.table.rows.forEach((r) => out.add(r[0]));
    }
    if (course.sample) out.add(course.sample);
    return [...out].map((t) => String(t).normalize('NFC').trim()).filter(Boolean);
  }

  const api = { audioKey, audioTexts };
  root.LLShared = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
