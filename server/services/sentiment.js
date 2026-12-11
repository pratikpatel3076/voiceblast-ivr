// Keyword sentiment for call responses (English + Hinglish).
// Matching is on whole words/phrases: the old substring check matched
// "ha" inside "that", "no" inside "know", "ok" inside "book", and so on.
// Negative phrases are removed before positive words are counted, so
// "not interested" / "nahi chahiye" no longer also count as positive.

const POSITIVE_KEYWORDS = [
  "yes","haan","ha","han","interested","interest","theek","okay","ok","sure",
  "bilkul","chahiye","batao","details","send","call back","callback","zaroor",
  "accha","achha","bolo","sunna","agree","approved","good",
  // attendance follow-ups
  "will come","i will attend","coming","aaunga","aaungi","aa jaunga","aa jaungi",
  "kal se","from tomorrow","next week","definitely","promise",
];
const NEGATIVE_KEYWORDS = [
  "no","nahi","nahin","na","nope","not interested","remove","stop","don't call","dont call",
  "mat karo","band karo","busy","later","baad mein","nahi chahiye",
  "disturb","spam","block","wrong number","galat",
  // attendance follow-ups
  "not coming","won't come","wont come","can't come","cant come","cannot come",
  "nahi aaunga","nahi aaungi","nahi aa sakta","nahi aa sakti","drop out","dropout","left college",
];

const normalise = (s) => ` ${String(s).toLowerCase().replace(/[^a-zऀ-ॿ']+/g, " ").replace(/\s+/g, " ").trim()} `;
const NEG = [...NEGATIVE_KEYWORDS].sort((a, b) => b.length - a.length).map(normalise);
const POS = [...POSITIVE_KEYWORDS].sort((a, b) => b.length - a.length).map(normalise);

function countAndStrip(text, phrases) {
  let score = 0;
  for (const p of phrases) {
    while (text.includes(p)) {
      score++;
      text = text.replace(p, " ");
    }
  }
  return { score, text };
}

function classifySentiment(transcript) {
  if (!transcript || !String(transcript).trim()) return "no_response";
  const neg = countAndStrip(normalise(transcript), NEG);
  const pos = countAndStrip(neg.text, POS);
  if (neg.score > pos.score) return "negative";
  if (pos.score > neg.score) return "positive";
  return "neutral";
}

module.exports = { classifySentiment, POSITIVE_KEYWORDS, NEGATIVE_KEYWORDS };
