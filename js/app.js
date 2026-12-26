import {
  createEntry, dailyScores, dayKey, editedTimestamp, formatNumber, mergeEntries, parseEntries,
  sortEntries, summarize, timeOfDay, toCsv, toInputValue, topTags, updateEntry
} from './entries.js';
import { BACKUP_KEY, ENTRIES_KEY, loadBackupStatus, loadEntries, saveBackupStatus, saveEntries } from './storage.js';
import { requestPersistentStorage, setupInstall, setupUpdates } from './pwa.js';

const TABS = ['registrer', 'statistik', 'historik'];
const TAGS = ['Før mad', 'Efter mad', 'Oppustet', 'Kvalme', 'Stress', 'Medicin taget'];
const SCORES = [
  ['Ingen smerte', 'Helt rolig mave uden ubehag.'],
  ['Meget mild', 'Knap mærkbar murren eller let uro.'],
  ['Mild', 'Let ubehag, påvirker ikke hverdagen.'],
  ['Let til moderat', 'Mærkbar smerte, men kan ignoreres i perioder.'],
  ['Moderat (let)', 'Tydelig smerte, begynder at forstyrre fokus.'],
  ['Moderat', 'Ubehageligt og svært at ignorere i længere tid.'],
  ['Moderat til stærk', 'Hæmmer almindelige aktiviteter en del.'],
  ['Stærk smerte', 'Dominerer opmærksomheden. Behov for pause.'],
  ['Meget stærk', 'Svært at koncentrere sig eller bevæge sig frit.'],
  ['Ekstrem smerte', 'Næsten uudholdelig. Overvej at kontakte læge.'],
  ['Værst tænkeligt', 'Den værste smerte, du kan forestille dig.']
];

const $ = id => document.getElementById(id);

let entries = [];
let backupStatus = loadBackupStatus();
let selectedScore = null;
let selectedTags = new Set();
let timeWasEdited = false;
let editingEntry = null;
let chartDays = 7;
let chart = null;
let toastTimer = null;

// ---------- Hjælpere ----------

function createElement(tag, { className = '', text = '' } = {}, ...children) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  element.append(...children);
  return element;
}

function createButton(text, className, onClick) {
  const button = createElement('button', { className, text });
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

const countEntries = count => `${count} ${count === 1 ? 'registrering' : 'registreringer'}`;

function levelClass(score) {
  if (score <= 2) return 'level-mild';
  return score <= 5 ? 'level-moderate' : 'level-severe';
}

function showToast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}

/** Viser en dialog og returnerer den valgte handlings value, eller '' ved annullering. */
function ask(title, text, actions) {
  const dialog = $('dialog');
  $('dialog-title').textContent = title;
  $('dialog-text').textContent = text;
  $('dialog-actions').replaceChildren(
    ...actions.map(({ label, value, style = '' }) => createButton(label, `button ${style}`, () => dialog.close(value))),
    createButton('Annuller', 'button secondary', () => dialog.close(''))
  );
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true });
  });
}

// ---------- Data og backupstatus ----------

/** Gemmer først og opdaterer derefter tilstanden, så skærmen aldrig viser noget, der ikke er gemt. */
function commit(newEntries, newBackupStatus) {
  try {
    saveEntries(newEntries);
    saveBackupStatus(newBackupStatus);
  } catch {
    showToast('Kunne ikke gemme. Enhedens lager er måske fuldt.');
    return false;
  }
  entries = newEntries;
  backupStatus = newBackupStatus;
  render();
  return true;
}

const withChanges = count => ({ ...backupStatus, unsavedChanges: backupStatus.unsavedChanges + count });
const backedUpNow = () => ({ lastBackupAt: new Date().toISOString(), unsavedChanges: 0 });

function renderBackupStatus() {
  const { lastBackupAt, unsavedChanges } = backupStatus;
  const lastBackup = lastBackupAt && new Date(lastBackupAt).toLocaleString('da-DK', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
  $('last-backup').textContent = `Senest: ${lastBackup ?? 'aldrig'}`;
  $('backup-bar').hidden = unsavedChanges === 0 || entries.length === 0;
  $('backup-bar-text').textContent = unsavedChanges === 1
    ? '1 ændring er ikke i backup'
    : `${unsavedChanges} ændringer er ikke i backup`;
}

// ---------- Registrér ----------

function renderForm() {
  $('score-grid').replaceChildren(...SCORES.map(([title], score) => {
    const button = createButton(String(score), levelClass(score), () => {
      selectedScore = score;
      updateForm();
    });
    button.setAttribute('aria-label', `${score}, ${title}`);
    return button;
  }));
  $('tag-buttons').replaceChildren(...TAGS.map(tag => createButton(tag, '', () => {
    if (!selectedTags.delete(tag)) selectedTags.add(tag);
    updateForm();
  })));
  updateForm();
}

function updateForm() {
  [...$('score-grid').children].forEach((button, score) => {
    button.setAttribute('aria-pressed', score === selectedScore);
  });
  [...$('tag-buttons').children].forEach(button => {
    button.setAttribute('aria-pressed', selectedTags.has(button.textContent));
  });
  const [title, description] = selectedScore === null
    ? ['Vælg et tal fra 0 til 10', '0 er ingen smerte, 10 er værst tænkeligt.']
    : [`${selectedScore} – ${SCORES[selectedScore][0]}`, SCORES[selectedScore][1]];
  $('score-title').textContent = title;
  $('score-description').textContent = description;

  const isEditing = editingEntry !== null;
  $('edit-bar').hidden = !isEditing;
  $('save-button').textContent = isEditing ? 'Gem ændringer' : 'Gem registrering';
}

function resetForm() {
  editingEntry = null;
  selectedScore = null;
  selectedTags = new Set();
  $('entry-note').value = '';
  setTimeToNow();
  updateForm();
}

async function startEditing(entry) {
  const hasDraft = editingEntry !== null || timeWasEdited || selectedScore !== null
    || selectedTags.size > 0 || $('entry-note').value.trim() !== '';
  if (hasDraft && !await ask('Kassér det påbegyndte?', 'Formularen indeholder noget, der ikke er gemt.',
    [{ label: 'Kassér og redigér', value: 'discard', style: 'danger' }])) return;

  editingEntry = entry;
  selectedScore = entry.score;
  selectedTags = new Set(entry.tags);
  $('entry-note').value = entry.note;
  $('entry-time').value = toInputValue(new Date(entry.timestamp));
  updateForm();
  location.hash = '#registrer';
}

function cancelEditing() {
  resetForm();
  location.hash = '#historik';
}

function setTimeToNow() {
  $('entry-time').value = toInputValue(new Date());
  timeWasEdited = false;
}

function refreshTime() {
  if (!timeWasEdited && editingEntry === null) setTimeToNow();
}

function handleSave() {
  if (selectedScore === null) {
    showToast('Vælg først en score fra 0 til 10');
    return;
  }
  const time = $('entry-time').value;
  const original = editingEntry;
  const timestamp = original
    ? editedTimestamp(original.timestamp, time)
    : (time ? new Date(time) : new Date()).toISOString();
  if (new Date(timestamp) > new Date()) {
    showToast('Tidspunktet kan ikke ligge i fremtiden');
    return;
  }
  const values = { timestamp, score: selectedScore, tags: [...selectedTags], note: $('entry-note').value.trim() };
  const newEntries = original
    ? updateEntry(entries, original.id, values)
    : sortEntries([createEntry(values), ...entries]);
  if (!commit(newEntries, withChanges(1))) return;

  requestPersistentStorage();
  resetForm();
  if (original) location.hash = '#historik';
  showToast(original ? 'Ændringer gemt' : 'Registrering gemt');
}

// ---------- Statistik ----------

function createMeter(label, value, percent) {
  const fill = createElement('div', { className: 'meter-fill' });
  fill.style.width = `${percent}%`;
  return createElement('div', {},
    createElement('div', { className: 'row' }, createElement('span', { text: label }), createElement('small', { text: value })),
    createElement('div', { className: 'meter-track' }, fill));
}

function renderStatistics() {
  const summary = summarize(entries);
  $('stat-count').textContent = summary.count;
  $('stat-average').textContent = summary.average === null ? '–' : formatNumber(summary.average);
  $('stat-max').textContent = summary.max ?? '–';
  $('stat-high-days').textContent = summary.highDays;

  $('time-of-day').replaceChildren(...timeOfDay(entries).map(period => createMeter(
    period.label,
    period.count ? `${period.count} reg. · gns. ${formatNumber(period.average)}` : 'Ingen',
    entries.length ? (period.count / entries.length) * 100 : 0
  )));

  const tags = topTags(entries);
  $('top-tags').replaceChildren(...(tags.length
    ? tags.map(({ tag, count }) => createMeter(tag, String(count), (count / tags[0].count) * 100))
    : [createElement('p', { className: 'empty', text: 'Ingen endnu.' })]));

  renderChart();
}

function renderChart() {
  const styles = getComputedStyle(document.documentElement);
  const color = name => styles.getPropertyValue(name).trim();
  const days = dailyScores(entries, chartDays);
  const line = (label, key, borderColor, borderDash = []) => ({
    label, borderColor, borderDash, backgroundColor: borderColor, data: days.map(day => day[key]),
    borderWidth: 2.5, pointRadius: 3.5, spanGaps: true
  });

  chart?.destroy();
  chart = new Chart($('pain-chart'), {
    type: 'line',
    data: {
      labels: days.map(day => day.date.toLocaleDateString('da-DK', { day: 'numeric', month: 'short' })),
      datasets: [
        line('Maks', 'max', color('--severe-strong'), [4, 4]),
        line('Gennemsnit', 'average', color('--brand'))
      ]
    },
    options: {
      animation: false,
      locale: 'da-DK',
      maintainAspectRatio: false,
      color: color('--text-muted'),
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 12 } },
        tooltip: { callbacks: { label: item => `${item.dataset.label}: ${formatNumber(item.parsed.y)}` } }
      },
      scales: {
        y: { min: 0, max: 10, ticks: { stepSize: 2, color: color('--text-muted') }, grid: { color: color('--border') } },
        x: { ticks: { maxRotation: 0, maxTicksLimit: 7, color: color('--text-muted') }, grid: { display: false } }
      }
    }
  });
}

// ---------- Historik ----------

function createHistoryItem(entry) {
  const date = new Date(entry.timestamp);
  const day = date.toLocaleDateString('da-DK', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const time = date.toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' });

  const details = createElement('div', { className: 'details' }, createElement('strong', { text: `${day} kl. ${time}` }));
  if (entry.tags.length) details.append(createElement('p', { text: entry.tags.join(' · ') }));
  if (entry.note) details.append(createElement('div', { text: entry.note }));

  const editButton = createButton('Redigér', 'link-button', () => startEditing(entry));
  editButton.setAttribute('aria-label', `Redigér registrering fra ${day} kl. ${time}`);
  const deleteButton = createButton('Slet', 'link-button danger', () => handleDelete(entry.id));
  deleteButton.setAttribute('aria-label', `Slet registrering fra ${day} kl. ${time}`);

  return createElement('li', {},
    createElement('div', { className: `score ${levelClass(entry.score)}`, text: String(entry.score) }), details,
    createElement('div', { className: 'actions' }, editButton, deleteButton));
}

function renderHistory() {
  $('history-count').textContent = countEntries(entries.length);
  $('clear-button').hidden = entries.length === 0;
  $('history-list').replaceChildren(...(entries.length
    ? entries.map(createHistoryItem)
    : [createElement('p', { className: 'empty', text: 'Ingen registreringer endnu.' })]));
}

async function handleDelete(id) {
  const answer = await ask('Slet registrering?', 'Den fjernes permanent fra denne enhed.',
    [{ label: 'Slet', value: 'delete', style: 'danger' }]);
  if (answer && commit(entries.filter(entry => entry.id !== id), withChanges(1))) showToast('Registrering slettet');
}

async function handleClear() {
  const answer = await ask('Slet alle data?', `${countEntries(entries.length)} fjernes permanent. Gem en backup først, hvis du vil beholde dem.`,
    [{ label: 'Slet alt', value: 'delete', style: 'danger' }]);
  if (answer && commit([], { ...backupStatus, unsavedChanges: 0 })) showToast('Alle data er slettet');
}

// ---------- Backup og eksport ----------

function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const link = createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Returnerer true, når filen er delt eller sendt til download. */
async function shareOrDownload(file) {
  const isTouchDevice = matchMedia('(pointer: coarse)').matches;
  if (isTouchDevice && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error.name === 'AbortError') return false;
    }
  }
  downloadFile(file);
  return true;
}

async function handleBackup() {
  if (!entries.length) {
    showToast('Der er ingen registreringer at gemme');
    return;
  }
  // .txt, fordi Chrome ikke tillader deling af .json-filer. Indholdet er almindelig JSON.
  const file = new File([JSON.stringify(entries, null, 2)], `healthlog-${dayKey(new Date())}.txt`, { type: 'text/plain' });
  if (await shareOrDownload(file) && commit(entries, backedUpNow())) showToast('Backup er gemt eller delt');
}

async function handleCsvExport() {
  if (!entries.length) {
    showToast('Der er ingen registreringer at eksportere');
    return;
  }
  await shareOrDownload(new File([toCsv(entries)], `healthlog-${dayKey(new Date())}.csv`, { type: 'text/csv' }));
}

async function handleImport(event) {
  const [file] = event.target.files;
  if (!file) return;

  let imported = [];
  try {
    imported = parseEntries(JSON.parse(await file.text()));
  } catch {
    // Behandles som en fil uden gyldige registreringer.
  }
  event.target.value = '';
  if (!imported.length) {
    showToast('Filen er ikke en gyldig backup');
    return;
  }

  // Uden lokale data er der intet at vælge imellem.
  const mode = entries.length === 0 ? 'replace' : await ask('Gendan backup', `Filen indeholder ${countEntries(imported.length)}.`, [
    { label: 'Flet med eksisterende', value: 'merge' },
    { label: 'Erstat alt på enheden', value: 'replace', style: 'danger' }
  ]);

  if (mode === 'replace' && commit(imported, backedUpNow())) {
    showToast(`${countEntries(imported.length)} gendannet`);
  }
  if (mode === 'merge') {
    const merged = mergeEntries(entries, imported);
    if (commit(merged.entries, withChanges(merged.addedCount))) showToast(`${countEntries(merged.addedCount)} tilføjet`);
  }
}

// ---------- Navigation og opstart ----------

function currentTab() {
  const tab = location.hash.slice(1);
  return TABS.includes(tab) ? tab : TABS[0];
}

function isUnchanged(entry) {
  const current = entries.find(({ id }) => id === entry.id);
  return JSON.stringify(current) === JSON.stringify(entry);
}

function render() {
  // Er registreringen slettet, gendannet eller ændret i en anden fane, må formularen ikke overskrive den.
  if (editingEntry !== null && !isUnchanged(editingEntry)) resetForm();

  const activeTab = currentTab();
  for (const tab of TABS) $(`tab-${tab}`).hidden = tab !== activeTab;
  for (const link of document.querySelectorAll('nav a')) {
    link.setAttribute('aria-current', link.hash === `#${activeTab}` ? 'page' : 'false');
  }
  renderBackupStatus();
  if (activeTab === 'statistik') renderStatistics();
  if (activeTab === 'historik') renderHistory();
}

function reload() {
  const { entries: loadedEntries, isCorrupt } = loadEntries();
  entries = loadedEntries;
  backupStatus = loadBackupStatus();
  render();
  if (isCorrupt) showToast('Gemte data kunne ikke læses og er lagt til side. Gendan fra en backup.');
}

function handleResume() {
  if (document.hidden) return;
  refreshTime();
  render();
}

$('save-button').addEventListener('click', handleSave);
$('cancel-edit-button').addEventListener('click', cancelEditing);
$('now-button').addEventListener('click', setTimeToNow);
$('entry-time').addEventListener('input', () => { timeWasEdited = true; });
$('backup-button').addEventListener('click', handleBackup);
$('quick-backup-button').addEventListener('click', handleBackup);
$('csv-button').addEventListener('click', handleCsvExport);
$('import-button').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', handleImport);
$('clear-button').addEventListener('click', handleClear);

const rangeButtons = [...document.querySelectorAll('[data-range]')];
for (const button of rangeButtons) {
  button.addEventListener('click', () => {
    chartDays = Number(button.dataset.range);
    rangeButtons.forEach(other => other.setAttribute('aria-pressed', other === button));
    renderChart();
  });
}

window.addEventListener('hashchange', () => {
  refreshTime();
  render();
  document.querySelector('main').scrollTop = 0;
});
window.addEventListener('storage', event => { if ([ENTRIES_KEY, BACKUP_KEY].includes(event.key)) reload(); });
document.addEventListener('visibilitychange', handleResume);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);

renderForm();
setTimeToNow();
reload();
setupInstall($('install-button'), showToast);
setupUpdates($('update-bar'), $('update-button')).catch(error => console.warn('Offline-understøttelse er ikke aktiv', error));
