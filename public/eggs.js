// The words for what the server keeps as keys and numbers. No page or network here, so it can be tested alone.

export const STYLES = {
  scrambled: 'Scrambled', sunny: 'Sunny side up', over: 'Fried and flipped', omelet: 'Omelet', poached: 'Poached',
  'soft-boiled': 'Soft-boiled', 'hard-boiled': 'Hard-boiled', baked: 'Baked', other: 'Something else',
};

// Index 1 to 5.
export const QUALITY = [null, { word: 'Disaster', tone: 'bad' }, { word: 'Messy', tone: 'warn' }, { word: 'Okay', tone: 'unknown' }, { word: 'Good', tone: 'good' }, { word: 'Perfect', tone: 'good' }];
export const MOOD = [null, 'Low', 'Meh', 'Okay', 'Good', 'Great'];
export const ENERGY = [null, 'Drained', 'Tired', 'Okay', 'Lively', 'Buzzing'];

export const OUTLOOK = { bright: { word: 'Good day', tone: 'good' }, mixed: { word: 'Mixed day', tone: 'info' }, careful: { word: 'Take care', tone: 'warn' } };

// The owner's own date, as the server keeps it.
export const dayOf = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// "Today", "Yesterday" or "Dec 24".
export function dayName(day, today = dayOf()) {
  if (day === today) return 'Today';
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const [ty, tm, td] = today.split('-').map(Number);
  if (Math.round((new Date(ty, tm - 1, td) - date) / 86_400_000) === 1) return 'Yesterday';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(y !== ty && { year: 'numeric' }) });
}

export const title = (egg) => STYLES[egg.style] ?? (egg.read_state === 'pending' ? 'Reading your egg…' : 'Unnamed egg');

// The newest egg of today, which is the one the Oracle reads.
export const todays = (eggs, today = dayOf()) => eggs.find((e) => e.day === today) ?? null;

// A photo is read within seconds. After two minutes something went wrong, so stop waiting.
export const stillReading = (egg, now = Date.now()) => egg.read_state === 'pending' && now - Date.parse(egg.created_at) < 120_000;
