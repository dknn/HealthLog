import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  dailyScores, dayKey, editedTimestamp, formatNumber, mergeEntries, parseEntries,
  sortEntries, summarize, timeOfDay, toCsv, topTags, updateEntry
} from '../js/entries.js';

/** Lokal tid, så testene giver samme resultat i alle tidszoner. */
const at = (day, hour = 12, minute = 0) => new Date(2026, 0, day, hour, minute).toISOString();
const entry = (id, day, score, extra = {}) => ({ id, timestamp: at(day), score, tags: [], note: '', ...extra });
const ids = entries => entries.map(({ id }) => id);

describe('parseEntries', () => {
  test('bevarer gyldige registreringer og sorterer nyeste først', () => {
    const older = entry('a', 1, 0, { tags: ['Stress'], note: 'Kaffe' });
    const newer = entry('b', 2, 10);
    assert.deepEqual(parseEntries([older, newer]), [newer, older]);
  });

  test('afviser data, der ikke er en liste', () => {
    assert.throws(() => parseEntries({ entries: [] }), TypeError);
  });

  test('springer ugyldige registreringer og demo-data over', () => {
    const invalid = [
      null,
      entry('for-høj', 1, 11),
      entry('negativ', 1, -1),
      entry('decimal', 1, 2.5),
      entry('tekst', 1, '5'),
      { ...entry('dato', 1, 5), timestamp: 'i går' },
      entry('demo_1', 1, 5)
    ];
    assert.deepEqual(ids(parseEntries([...invalid, entry('ok', 1, 5)])), ['ok']);
  });

  test('giver manglende og dublerede id nye unikke værdier', () => {
    const parsed = parseEntries([entry('a', 1, 1), entry('a', 2, 2), entry(undefined, 3, 3)]);
    assert.equal(new Set(ids(parsed)).size, 3);
    assert.ok(ids(parsed).every(id => typeof id === 'string'));
  });

  test('retter ugyldige tags og noter', () => {
    const [parsed] = parseEntries([entry('a', 1, 1, { tags: ['Stress', 7], note: 42 })]);
    assert.deepEqual(parsed.tags, ['Stress']);
    assert.equal(parsed.note, '');
  });
});

describe('mergeEntries', () => {
  test('tilføjer nye registreringer i sorteret rækkefølge', () => {
    const { entries, addedCount } = mergeEntries([entry('a', 1, 1)], [entry('b', 2, 2)]);
    assert.deepEqual(ids(entries), ['b', 'a']);
    assert.equal(addedCount, 1);
  });

  test('springer registreringer med samme tidspunkt og score over', () => {
    const { entries, addedCount } = mergeEntries([entry('a', 1, 1)], [entry('b', 1, 1)]);
    assert.deepEqual(ids(entries), ['a']);
    assert.equal(addedCount, 0);
  });

  test('beholder enhedens rettede version, når en ældre backup flettes ind', () => {
    const edited = entry('a', 1, 8);
    const { entries, addedCount } = mergeEntries([edited], [entry('a', 1, 3)]);
    assert.deepEqual(entries, [edited]);
    assert.equal(addedCount, 0);
  });
});

describe('redigering', () => {
  test('updateEntry ændrer kun den valgte registrering og sorterer igen', () => {
    const entries = [entry('b', 2, 2), entry('a', 1, 1)];
    const changes = { timestamp: at(3), score: 7, tags: ['Stress'], note: 'Rettet' };
    assert.deepEqual(updateEntry(entries, 'a', changes), [{ id: 'a', ...changes }, entry('b', 2, 2)]);
    assert.deepEqual(entries[1], entry('a', 1, 1));
  });

  test('editedTimestamp bevarer sekunder, når tidspunktet ikke er ændret', () => {
    const original = new Date(2026, 0, 1, 8, 30, 45, 123).toISOString();
    assert.equal(editedTimestamp(original, '2026-01-01T08:30'), original);
  });

  test('editedTimestamp bevarer tidspunktet, når feltet er tomt', () => {
    assert.equal(editedTimestamp(at(1), ''), at(1));
  });

  test('editedTimestamp bruger et nyt tidspunkt', () => {
    assert.equal(editedTimestamp(at(1), '2026-01-02T09:15'), at(2, 9, 15));
  });
});

describe('statistik', () => {
  test('sortEntries ændrer ikke den oprindelige liste', () => {
    const original = [entry('a', 1, 1), entry('b', 2, 2)];
    assert.deepEqual(ids(sortEntries(original)), ['b', 'a']);
    assert.deepEqual(ids(original), ['a', 'b']);
  });

  test('summarize tæller dage med score på mindst 5 én gang', () => {
    const entries = [entry('a', 1, 5), entry('b', 1, 9), entry('c', 2, 4)];
    assert.deepEqual(summarize(entries), { count: 3, average: 6, max: 9, highDays: 1 });
  });

  test('summarize håndterer en tom log', () => {
    assert.deepEqual(summarize([]), { count: 0, average: null, max: null, highDays: 0 });
  });

  test('dailyScores dækker hele perioden, også dage uden registreringer', () => {
    const days = dailyScores([entry('a', 1, 2), entry('b', 3, 4), entry('c', 3, 8)], 3, new Date(2026, 0, 3));
    assert.deepEqual(
      days.map(({ date, average, max }) => [dayKey(date), average, max]),
      [['2026-01-01', 2, 2], ['2026-01-02', null, null], ['2026-01-03', 6, 8]]
    );
  });

  test('timeOfDay fordeler timer korrekt, også hen over midnat', () => {
    const hours = [6, 10, 14, 22, 5];
    const entries = hours.map((hour, score) => entry(String(hour), 1, score, { timestamp: at(1, hour) }));
    assert.deepEqual(timeOfDay(entries).map(({ count, average }) => [count, average]), [[1, 0], [1, 1], [1, 2], [2, 3.5]]);
  });

  test('topTags tæller kun registreringer med mindst 4 og viser hyppigste først', () => {
    const entries = [
      entry('a', 1, 4, { tags: ['Kvalme', 'Stress'] }),
      entry('b', 2, 8, { tags: ['Stress'] }),
      entry('c', 3, 3, { tags: ['Kvalme'] })
    ];
    assert.deepEqual(topTags(entries), [{ tag: 'Stress', count: 2 }, { tag: 'Kvalme', count: 1 }]);
  });

  test('formatNumber bruger dansk decimalkomma', () => {
    assert.equal(formatNumber(4.26), '4,3');
  });
});

test('toCsv har BOM, semikolon og escapede anførselstegn', () => {
  const csv = toCsv([entry('a', 1, 7, { timestamp: at(1, 8, 30), tags: ['Stress', 'Kvalme'], note: 'Spiste "is"; meget' })]);
  assert.equal(csv, '\uFEFF"Dato";"Tidspunkt";"Score";"Tags";"Note"\r\n'
    + '"2026-01-01";"08.30";"7";"Stress, Kvalme";"Spiste ""is""; meget"');
});

test('toCsv forhindrer, at regneark læser noter som formler', () => {
  const rows = toCsv(['-lidt ondt', '+kaffe', '=1+1', '@hjemme', 'a-b'].map(note => entry('a', 1, 7, { note }))).split('\r\n').slice(1);
  assert.deepEqual(rows.map(row => row.split(';').at(-1)), ['"\'-lidt ondt"', '"\'+kaffe"', '"\'=1+1"', '"\'@hjemme"', '"a-b"']);
});
