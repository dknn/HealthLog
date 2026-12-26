// Rene funktioner til registreringer: validering, fletning, statistik og eksport.
// Ingen adgang til DOM eller lagring.

const newId = () => `e_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const byNewest = (a, b) => b.timestamp.localeCompare(a.timestamp);
const duplicateKey = entry => `${entry.timestamp}|${entry.score}`;
const average = numbers => numbers.reduce((sum, n) => sum + n, 0) / numbers.length;

export const formatNumber = n => n.toFixed(1).replace('.', ',');

export function createEntry({ timestamp, score, tags, note }) {
  return { id: newId(), timestamp, score, tags, note };
}

export function updateEntry(entries, id, changes) {
  return sortEntries(entries.map(entry => (entry.id === id ? { ...entry, ...changes } : entry)));
}

export function sortEntries(entries) {
  return [...entries].sort(byNewest);
}

/** Returnerer kun gyldige registreringer. Demo-data fra den gamle version sorteres fra. */
export function parseEntries(value) {
  if (!Array.isArray(value)) throw new TypeError('Forventede en liste af registreringer');

  const usedIds = new Set();
  const entries = [];

  for (const item of value) {
    const date = new Date(item?.timestamp ?? NaN);
    const isValid = !Number.isNaN(date.getTime())
      && Number.isInteger(item.score) && item.score >= 0 && item.score <= 10;
    if (!isValid || String(item.id).startsWith('demo_')) continue;

    const id = typeof item.id === 'string' && !usedIds.has(item.id) ? item.id : newId();
    usedIds.add(id);
    entries.push({
      id,
      timestamp: date.toISOString(),
      score: item.score,
      tags: Array.isArray(item.tags) ? item.tags.filter(tag => typeof tag === 'string') : [],
      note: typeof item.note === 'string' ? item.note : ''
    });
  }
  return sortEntries(entries);
}

/** Findes samme id allerede, beholdes enhedens version, så en gammel backup ikke fortryder en rettelse. */
export function mergeEntries(existing, imported) {
  const keys = new Set(existing.map(duplicateKey));
  const ids = new Set(existing.map(entry => entry.id));
  const added = imported.filter(entry => !ids.has(entry.id) && !keys.has(duplicateKey(entry)));
  return { entries: sortEntries([...existing, ...added]), addedCount: added.length };
}

export function dayKey(date) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Lokal tid i det format, som et datetime-local-felt bruger. */
export function toInputValue(date) {
  return `${dayKey(date)}T${date.toTimeString().slice(0, 5)}`;
}

/** Feltet har kun minutter, så et uændret tidspunkt beholdes præcist. */
export function editedTimestamp(original, inputValue) {
  const isUnchanged = !inputValue || inputValue === toInputValue(new Date(original));
  return isUnchanged ? original : new Date(inputValue).toISOString();
}

export function summarize(entries) {
  const scores = entries.map(entry => entry.score);
  const highDays = entries.filter(entry => entry.score >= 5).map(entry => dayKey(new Date(entry.timestamp)));
  return {
    count: entries.length,
    average: scores.length ? average(scores) : null,
    max: scores.length ? Math.max(...scores) : null,
    highDays: new Set(highDays).size
  };
}

export function dailyScores(entries, dayCount, today = new Date()) {
  const scoresByDay = new Map();
  for (const entry of entries) {
    const key = dayKey(new Date(entry.timestamp));
    scoresByDay.set(key, [...(scoresByDay.get(key) ?? []), entry.score]);
  }

  return Array.from({ length: dayCount }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (dayCount - 1 - index));
    const scores = scoresByDay.get(dayKey(date)) ?? [];
    return {
      date,
      average: scores.length ? average(scores) : null,
      max: scores.length ? Math.max(...scores) : null
    };
  });
}

export function timeOfDay(entries) {
  const periods = [
    { label: 'Morgen (06–10)', from: 6, to: 10 },
    { label: 'Formiddag/middag (10–14)', from: 10, to: 14 },
    { label: 'Eftermiddag/aften (14–22)', from: 14, to: 22 },
    { label: 'Nat (22–06)', from: 22, to: 6 }
  ];
  return periods.map(({ label, from, to }) => {
    const scores = entries
      .filter(entry => {
        const hour = new Date(entry.timestamp).getHours();
        return from < to ? hour >= from && hour < to : hour >= from || hour < to;
      })
      .map(entry => entry.score);
    return { label, count: scores.length, average: scores.length ? average(scores) : null };
  });
}

export function topTags(entries, minimumScore = 4) {
  const counts = new Map();
  for (const entry of entries.filter(e => e.score >= minimumScore)) {
    for (const tag of entry.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count);
}

/** Excel læser fx "-lidt ondt" som en formel. En apostrof foran gør det til tekst. */
const asText = value => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);

/** Semikolon og BOM, så dansk Excel åbner filen korrekt. */
export function toCsv(entries) {
  const quote = value => `"${String(value).replaceAll('"', '""')}"`;
  const rows = entries.map(entry => {
    const date = new Date(entry.timestamp);
    const time = date.toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' });
    return [dayKey(date), time, entry.score, asText(entry.tags.join(', ')), asText(entry.note)];
  });
  const lines = [['Dato', 'Tidspunkt', 'Score', 'Tags', 'Note'], ...rows].map(row => row.map(quote).join(';'));
  return `\uFEFF${lines.join('\r\n')}`;
}
