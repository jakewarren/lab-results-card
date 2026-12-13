import { isUnread } from './review-state.js';

/** @typedef {import('./results.js').Row} Row */

const KINDS = {
  lines: "The box holds only the lines we couldn't read.",
  text: "The box holds your whole report: your name, date of birth and everything else printed on it. You can delete what you don't want to share before you copy.",
  scan: 'Your PDF has your name and date of birth on it. Attach it to your message along with this text.',
};
const ERRORS = {
  'Not a list': "We couldn't find any results in this. Copy your AI's whole answer and paste it again.",
  'Cut off': 'This answer stops partway. Ask your AI to send the whole list again, then paste it here.',
  'None filled': "Your AI didn't recognize any of these results. You can add them yourself or leave them out.",
};

/** What the member's own AI can be asked about.
 *  @param {Row[]} rows of the review
 *  @returns {{isWhole:boolean, rows:Row[]}} isWhole = it reads the whole report, because the page read no value of the report's;
 *  rows = the unread ones it's about, none = nothing to ask */
export function askFor(rows) {
  const unread = rows.filter(isUnread);
  // A result the member added isn't the report's.
  if (!rows.some((r) => r.value && r.origin !== 'added')) return { isWhole: true, rows: unread };
  // A result the AI found that the PDF's text doesn't show has no line to copy.
  return { isWhole: false, rows: unread.filter((r) => r.rawText) };
}

/**
 * Opens the dialog with the text to copy and the box for the answer.
 * @param {HTMLDialogElement} dialog
 * @param {{prompt:string, kind:'lines'|'text'|'scan', use:(reply:string)=>()=>void}} o
 *  use checks the answer and throws to keep the dialog open; the function it returns shows the result once the dialog is closed
 */
export function openAi(dialog, { prompt, kind, use }) {
  const $ = (id) => dialog.querySelector(`#${id}`);
  // The dialog gives the focus back to the control that had it.
  const opener = document.activeElement;

  function showError(text) {
    $('answer-error').textContent = text;
    $('answer').ariaInvalid = String(Boolean(text));
  }

  $('ai-kind').textContent = KINDS[kind];
  $('question').value = prompt;
  $('answer').value = '';
  $('copied').textContent = '';
  showError('');

  // What the member changes after copying hasn't been copied.
  $('question').oninput = () => { $('copied').textContent = ''; };
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('question').value);
      $('copied').textContent = 'Copied.';
    } catch {
      $('question').focus();
      $('question').setSelectionRange(0, $('question').value.length);
      $('copied').textContent = 'Press Copy in the menu that appears, or ⌘C or Ctrl+C.';
    }
  };
  $('use').onclick = () => {
    let show;
    try {
      show = use($('answer').value);
    } catch (error) {
      if (!Object.hasOwn(ERRORS, error.message)) throw error;
      showError(ERRORS[error.message]);
      return $('answer').focus();
    }
    dialog.onclose = null;
    dialog.close();
    show();
  };
  $('ai-cancel').onclick = () => dialog.close();
  dialog.onclose = () => opener?.focus();

  dialog.showModal();
  // The box keeps where it was scrolled to, by the member or by selecting it all.
  $('question').scrollTop = 0;
  $('ai-title').focus();
}
