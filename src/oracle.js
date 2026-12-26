// The Egg Oracle: reads the day ahead in an egg. For fun, and it says so.
// The outlook follows from how the egg turned out, so the same egg never gets a brighter or darker day by chance.
// The model words the reading; when it is down, the Oracle reads from its own book below.
import { ask, str } from './vision.js';

export const outlookOf = (quality) => (quality >= 4 ? 'bright' : quality === 3 ? 'mixed' : 'careful');

const QUALITY = ['', 'a disaster', 'messy', 'okay', 'good', 'perfect'];
const STYLE = {
  scrambled: 'scrambled eggs', sunny: 'a sunny-side-up egg', over: 'a fried egg, flipped', omelet: 'an omelet', poached: 'a poached egg',
  'soft-boiled': 'a soft-boiled egg', 'hard-boiled': 'a hard-boiled egg', baked: 'baked eggs', other: 'an egg dish',
};
const MOOD = ['', 'low', 'meh', 'okay', 'good', 'great'];
const ENERGY = ['', 'drained', 'tired', 'okay', 'lively', 'buzzing'];

const TITLES = {
  bright: ['A good day', 'A sunny day', 'A day that holds together'],
  mixed: ['A mixed day', 'A day of two halves', 'A day with a wobble'],
  careful: ['A day to pay attention', 'A day to go slowly', 'A day for a steady hand'],
};

const BOOK = {
  scrambled: {
    bright: 'Soft curds, nothing stuck to the pan. Many small things come together today without a fight.',
    mixed: 'Some curds soft, some dry. Parts of today go smoothly and parts need a second stir.',
    careful: 'The curds scattered. Today pulls you in several directions at once.',
  },
  sunny: {
    bright: 'The yolk sits whole and bright. The thing you care about most stays intact today.',
    mixed: 'The yolk held but the edges ran. The main thing goes well; the details need watching.',
    careful: 'The yolk broke. Something delicate needs a gentler hand today.',
  },
  over: {
    bright: 'A clean flip. A change of direction today lands the right way up.',
    mixed: 'The flip landed a little off center. Expect a change of plan, and give it room.',
    careful: "The flip went wrong. This is not a day to rush a turn.",
  },
  omelet: {
    bright: 'Folded neatly, with everything inside. Your plans hold together today.',
    mixed: 'The fold held, but the filling shows. A plan mostly works, with one loose end.',
    careful: "The fold tore. Today's plan is carrying too much.",
  },
  poached: {
    bright: 'A set white and a soft center. Patience pays today.',
    mixed: 'A few wisps got away. Most of what you wait for arrives; let the rest go.',
    careful: "It came apart in the water. Today doesn't reward hurry.",
  },
  'soft-boiled': {
    bright: 'Timed to the second. Your timing is good today, so trust it.',
    mixed: 'A little over, or a little under. Look at the clock twice today.',
    careful: 'The timing slipped. Something today depends on the minute.',
  },
  'hard-boiled': {
    bright: 'Firm all the way through, and the shell came off clean. You are ready for what today brings.',
    mixed: 'Solid, with a stubborn shell. You get there, but something takes more peeling than you expect.',
    careful: "Cracked in the pot. Don't force what resists today.",
  },
  baked: {
    bright: 'Set evenly from edge to edge. Slow, steady work pays off today.',
    mixed: 'Done at the edge, soft in the middle. One thing today needs longer than the rest.',
    careful: 'It caught at the edges. Check on things before they are due.',
  },
  other: {
    bright: 'It came out just as you meant it. Today goes your way.',
    mixed: 'Close to what you meant. Today is good enough, and good enough is fine.',
    careful: 'It got away from you. Today wants more of your attention than usual.',
  },
};

const ADVICE = {
  bright: 'Say yes to something today.',
  mixed: 'Leave a little slack in your plans.',
  careful: 'Be more attentive, and do one thing at a time.',
};

function adviceFor(outlook, mood, energy) {
  if (energy && energy <= 2) return 'Your energy is low. Pick the one thing that matters and let the rest wait.';
  if (mood && mood <= 2) return 'Your mood is low. Be kind to yourself; one small win will do.';
  if (outlook === 'careful' && energy >= 4) return 'You have energy to spare. Spend it on care, not speed.';
  if (outlook === 'bright' && mood >= 4) return 'You are in good spirits. Share them.';
  return ADVICE[outlook];
}

// The same egg always opens the book at the same line.
const pick = (list, seed) => list[[...seed].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % list.length];

export function fromBook(egg) {
  const outlook = outlookOf(egg.quality);
  return {
    outlook,
    title: pick(TITLES[outlook], egg.id),
    reading: (BOOK[egg.style] ?? BOOK.other)[outlook],
    advice: adviceFor(outlook, egg.mood, egg.energy),
  };
}

// Needs the egg's quality. Never fails: the book is the fallback.
export async function consult(env, egg) {
  const outlook = outlookOf(egg.quality);
  const known = [
    `The egg: ${STYLE[egg.style] ?? STYLE.other}. It turned out ${QUALITY[egg.quality]}.`,
    egg.reading?.seen && `What it looks like: ${egg.reading.seen}`,
    egg.mood && `The cook's mood this morning: ${MOOD[egg.mood]} (${egg.mood} of 5).`,
    egg.energy && `The cook's energy this morning: ${ENERGY[egg.energy]} (${egg.energy} of 5).`,
  ].filter(Boolean);
  try {
    const reply = await ask(env, [{ type: 'text', text: `You are the Egg Oracle, a warm and slightly theatrical fortune teller who reads the day ahead in a breakfast egg. It is a game, and kind.
${known.join('\n')}
The day's outlook is already decided by the egg: ${outlook === 'bright' ? 'a good day' : outlook === 'mixed' ? 'a mixed day' : 'a day that needs more attention and care'}. Don't change it.
Reply with JSON only:
{"title": "<the day in 3 to 6 words, starting with 'A day'>",
 "reading": "<two short sentences: first what you see in the egg, then what that means for the day>",
 "advice": "<one short, practical sentence for today that fits the cook's mood and energy>"}
Plain words. No emoji. No health, money or relationship predictions. Nothing frightening.` }], 0.9);
    const told = { outlook, title: str(reply.title, 60), reading: str(reply.reading, 400), advice: str(reply.advice, 200) };
    if (told.title && told.reading && told.advice) return told;
  } catch (err) {
    console.error('The Oracle read from its book', err);
  }
  return fromBook(egg);
}
