// Stable id for a spoken line: a hash of who says it and what they say. The voice pack is keyed by it, so
// editing a line in the script just means that line has no recording until the pack is rebuilt.
export function voiceId(who, text) {
  const s = `${who}|${text}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
