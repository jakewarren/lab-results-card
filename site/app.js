import { extractItems } from './lib/pdf-text.js';
import { createDictionary } from './lib/dictionary.js';
import { readReport } from './lib/report.js';
import { runChecks } from './lib/checks.js';
import { canCreateCard, cardRows, needsAttention } from './lib/review-state.js';
import { renderReview } from './lib/review-view.js';
import { linesPrompt, reportPrompt } from './lib/ai-prompt.js';
import { parseReply, fillRows, reportRows } from './lib/ai-reply.js';
import { askFor, openAi } from './lib/ai-view.js';
import { buildBundle } from './lib/fhir.js';
import { signCard, cardFileText, SHC_MIME } from './lib/shc.js';

const $ = (id) => document.getElementById(id);
const say = (text) => { $('status').textContent = text; };
const note = (text) => Object.assign(document.createElement('p'), { textContent: text });

/** The review as it stands, only ever in memory. */
let state;
/** Counts the chosen files: a slower earlier one must not replace a later one. */
let run = 0;
let isCreating = false;
const DOUBLE_TAP = 500; // ms
const ONE_TAP = 20; // ms
let tappedAt = -Infinity;
/** Whether the latest press began too soon after a tap: it never counts, however long it's held. */
let isExtra = false;

/** Of several quick taps only the first counts: what it changed may have brought another control under the finger. */
function dropExtraTap(event) {
  const { type, target, detail, timeStamp } = event;
  const since = timeStamp - tappedAt;
  // A label's click on its field belongs to the tap on the label. In Firefox it can come a moment later.
  const isPassedOn = target.labels?.length && since >= 0 && since < ONE_TAP;
  // The keyboard's clicks have no detail.
  if (!detail || isPassedOn) return;
  // Pressing a button also gives it the focus, and then the space bar would press it. In a field, a double click selects a word.
  if ((isExtra || since < DOUBLE_TAP) && (type === 'click' || target.closest('button'))) {
    event.preventDefault();
    event.stopPropagation();
  }
  if (type === 'click') {
    tappedAt = timeStamp;
    isExtra = false;
  }
}

function canMakeCard() {
  try {
    new CompressionStream('deflate-raw');
    return Boolean(crypto.subtle);
  } catch {
    return false;
  }
}

async function load() {
  const [pdfjs, data] = await Promise.all([
    import('./vendor/pdfjs/pdf.min.mjs'),
    fetch('data/dictionary.json').then((r) => r.json()),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.mjs';
  return { pdfjs, dict: createDictionary(data) };
}

/** @param {File} file @param {ReturnType<typeof load>} tools
 *  @returns {Promise<{message:string, review?:object, notes?:string[], dict?:object, report?:object}>} with a review and a message, the page offers only the member's AI */
async function readFile(file, tools) {
  const { pdfjs, dict } = await tools;
  let text;
  try {
    text = await extractItems(new Uint8Array(await file.arrayBuffer()), pdfjs);
  } catch (error) {
    return { message: error.name === 'PasswordException'
      ? 'This PDF is password-protected. Download an unprotected copy and try again.'
      : "This file couldn't be read as a PDF." };
  }
  const report = readReport(text.items, dict);
  const review = { rows: runChecks(report), patient: report.patient, collected: report.collected };
  // A cover page with text, then scanned pages: the AI reads the PDF itself.
  const isScan = text.emptyPages.length && !report.rows.some((r) => r.value);
  const asked = isScan ? { ...report, hasText: false, pdfText: '' } : report;
  if (!report.hasText) return { message: "This PDF is a scanned image, so this page can't read it. Use the PDF you downloaded from your lab or Function, or ask your own AI to read this one.", review, dict, report: asked };
  if (!report.rows.length) return { message: 'No lab results were found in this PDF. If it is a lab report, your own AI may be able to read it.', review, dict, report: asked };
  const notes = [];
  const pages = text.emptyPages;
  if (pages.length === 1) notes.push(`Page ${pages[0]} has no text, so we couldn't read it. If it shows results, add them with “Add a missed result”.`);
  if (pages.length > 1) notes.push(`Pages ${new Intl.ListFormat('en').format(pages.map(String))} have no text, so we couldn't read them. If they show results, add them with “Add a missed result”.`);
  if (report.otherReports) notes.push('This PDF holds more than one report. Only one is shown here: check the name and date below. To use another one, save it as its own PDF.');
  return { review, notes, dict, report: asked };
}

function showCount({ rows }) {
  const [ready, left] = [cardRows(rows).length, rows.filter(needsAttention).length];
  say(`${ready} ${ready === 1 ? 'result goes' : 'results go'} on the card. ${left || 'None'} ${left === 1 ? 'needs' : 'need'} attention.`);
}

/** Opens the dialog that asks the member's own AI about rows of the review.
 *  @param {import('./lib/report.js').Report} report as the AI sees it @param {object} dict */
const askAi = (report, dict) => (rows, done) => {
  const { isWhole, rows: unread } = askFor(rows);
  openAi($('ai'), {
    prompt: isWhole ? reportPrompt(report.pdfText, dict) : linesPrompt(unread, dict),
    kind: !isWhole ? 'lines' : report.hasText ? 'text' : 'scan',
    use(reply) {
      const answers = parseReply(reply);
      if (!isWhole) {
        const { rows: next, filled } = fillRows(report, rows, answers, dict);
        if (!filled.length) throw new Error('None filled');
        return () => done(next, filled);
      }
      const next = reportRows(report, rows, answers, dict);
      const found = next.filter((r) => !rows.includes(r));
      if (!found.some((r) => r.value)) throw new Error('Not a list');
      return () => {
        $('ask').hidden = true;
        $('review').hidden = false;
        $('notes').append(note(`Your AI found ${found.length} ${found.length === 1 ? 'result' : 'results'}. It can miss some, so compare that with your report.`));
        done(next, found.map((r) => r.id));
      };
    },
  });
};

async function chooseFile(file, tools) {
  const own = ++run;
  $('review').hidden = true;
  $('ask').hidden = true;
  $('notes').replaceChildren();
  say('Reading your report…');
  // The parse blocks the page, so the message has to be painted first.
  await new Promise((done) => { setTimeout(done, 50); });
  const { message, review, notes = [], dict, report } = await readFile(file, tools).catch((error) => {
    console.error(error);
    return { message: "Something went wrong, and the report couldn't be read. Check your connection, reload this page and try again." };
  });
  if (own !== run) return;
  if (!review) return say(message);
  $('notes').replaceChildren(...notes.map(note));
  const ask = renderReview($('review'), review, dict, (next) => {
    state = next;
    showCount(next);
  }, askAi(report, dict));
  // The review stays hidden until the member's AI has read the report.
  $('review').hidden = Boolean(message);
  if (message) {
    say(message);
    $('ask').hidden = false;
    $('ask').onclick = () => {
      // Safari doesn't focus a button that is clicked, and the dialog gives the focus back to it.
      $('ask').focus();
      ask();
    };
  }
  // A tap made while the report was read wasn't meant for what is there now.
  tappedAt = performance.now();
}

async function createCard() {
  if (isCreating || !canCreateCard(state).ok) return;
  isCreating = true;
  const own = run;
  try {
    const { patient, collected, rows } = state;
    // signCard only takes https, which a local preview doesn't have.
    const iss = location.protocol === 'https:' ? new URL('.', location.href).href.replace(/\/$/, '') : 'https://jakewarren.github.io/lab-results-card';
    const { jws } = await signCard({ bundle: buildBundle({ patient, collected, rows: cardRows(rows) }), iss, nbf: Math.floor(Date.now() / 1000) });
    if (own !== run) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([cardFileText(jws)], { type: SHC_MIME }));
    link.download = `lab-results-${collected.slice(0, 10)}.smart-health-card`;
    link.click();
    // Revoking it right away can cancel the download in iOS Safari.
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    say('Your card is ready. Save the file, then follow the steps below.');
    $('import').focus();
  } catch (error) {
    console.error(error);
    if (own === run) say("The card couldn't be made. Try again, or use another browser.");
  } finally {
    // Signing is quicker than a double tap, which would download the card twice.
    setTimeout(() => { isCreating = false; }, 1000);
  }
}

if (canMakeCard()) {
  const tools = load();
  tools.catch(console.error);
  $('file').addEventListener('change', ({ target }) => { if (target.files[0]) chooseFile(target.files[0], tools); });
  $('create').addEventListener('click', createCard);
  // On a touch screen, mousedown only comes when the finger is lifted.
  addEventListener('pointerdown', () => { isExtra = performance.now() - tappedAt < DOUBLE_TAP; }, true);
  for (const type of ['mousedown', 'click']) addEventListener(type, dropExtraTap, true);
  // A held Enter would go on to press what its first press brought up.
  addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.repeat) event.preventDefault(); }, true);
  // Leaving the page drops everything: the browser may have kept the page in memory.
  addEventListener('pageshow', ({ persisted }) => { if (persisted) location.reload(); });
} else {
  say("This browser can't make the card. Update to iOS 16.4 or later, or use a current browser, then reload.");
  $('file').disabled = true;
}
