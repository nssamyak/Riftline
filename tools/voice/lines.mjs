// Lists every spoken line in the script as JSON for render.py:
//   node tools/voice/lines.mjs > lines.json
// `text` is what the game shows (and what the clip is keyed by); `say` is what the voice model is asked to read.
import { spokenLines } from '../../src/story/story.js';
import { voiceId } from '../../src/audio/voiceId.js';

// spellings that read better aloud
const SAY = [
  [/^\.\.\.\s*/, ''],                 // Vey's lines fade in mid-sentence
  [/\.\.\.$/, '…'],                   // ...and trail off
  [/\.\.\.\s*/g, '… '],
  [/\bECHO\b/g, 'Echo'],
  [/\bSHIFT\b/g, 'Shift'],
  [/\bSPACE\b/g, 'Space'],
  [/\b2089\b/g, 'twenty eighty-nine'],
  [/\bVey\b/g, 'Vay'],
  [/\bGhats\b/g, 'Gahts'],
];

const lines = spokenLines().map(({ who, text }) => {
  let say = text;
  for (const [re, to] of SAY) say = say.replace(re, to);
  return { id: voiceId(who, text), who, text, say: say.trim() };
});
process.stdout.write(JSON.stringify(lines, null, 1) + '\n');
