// The guided course: a list of levels and, for each, the task and the tools.
import { h, store } from './dom.js';
import { Editor } from './editor.js';
import { usableCircuit } from './circuit.js';
import { LEVELS, library, check } from '../levels/levels.js';

const done = () => {
  const saved = store.get('done', {});
  return saved && typeof saved === 'object' ? saved : {};
};

export function learnView(host, { levelId, go }) {
  const level = LEVELS.find((l) => l.id === levelId) || LEVELS.find((l) => !done()[l.id]) || LEVELS[0];
  const index = LEVELS.indexOf(level);
  const chapters = [...new Set(LEVELS.map((l) => l.chapter))];
  const completed = done();

  const list = h('nav', { class: 'level-list', 'aria-label': 'levels' },
    chapters.map((chapter) => [
      h('h3', { text: chapter }),
      h('ul', {}, LEVELS.filter((l) => l.chapter === chapter).map((l) => h('li', {},
        h('a', { href: `#learn/${l.id}`, class: l === level ? 'current' : null, 'data-level': l.id },
          h('span', { class: 'tick', text: completed[l.id] ? '✓' : '○' }), l.title)))),
    ]));
  const picker = h('select', { class: 'level-picker', 'aria-label': 'choose a level', onchange: (e) => go(`learn/${e.target.value}`) },
    chapters.map((chapter) => h('optgroup', { label: chapter },
      LEVELS.filter((l) => l.chapter === chapter).map((l) => h('option', { value: l.id, selected: l === level, text: `${completed[l.id] ? '✓ ' : ''}${l.title}` })))));

  const result = h('p', { class: 'result', 'aria-live': 'polite' });
  const next = LEVELS[index + 1];
  const nextButton = next ? h('button', { type: 'button', class: 'primary next', onclick: () => go(`learn/${next.id}`), text: 'Next level →' }) : null;
  if (nextButton) nextButton.hidden = !completed[level.id];
  const hint = h('p', { class: 'hint', hidden: true, text: `Hint: ${level.hint || 'Read the task once more, one sentence at a time.'}` });

  const brief = h('div', { class: 'brief' }, level.brief.split('\n\n').map((para) => (para.startsWith('- ')
    ? h('ul', {}, para.split('\n').map((line) => h('li', { text: line.slice(2) })))
    : h('p', { text: para }))));
  const work = h('div', { class: 'work' });
  let attempt;
  let showSolution;
  let reset;

  const main = h('section', { class: 'level' },
    h('p', { class: 'crumb', text: `${level.chapter} · level ${index + 1} of ${LEVELS.length}` }),
    h('h2', { text: level.title }),
    brief,
    work,
    h('div', { class: 'level-actions' },
      h('button', {
        type: 'button', class: 'primary check', text: 'Check',
        onclick: () => {
          const outcome = check(level, attempt());
          result.textContent = outcome.message;
          result.className = `result ${outcome.pass ? 'pass' : 'fail'}`;
          if (outcome.pass) {
            store.set('done', { ...done(), [level.id]: true });
            list.querySelector(`[data-level="${level.id}"] .tick`).textContent = '✓';
            picker.querySelector(`option[value="${level.id}"]`).textContent = `✓ ${level.title}`;
            if (nextButton) nextButton.hidden = false;
          }
        },
      }),
      h('button', { type: 'button', class: 'show-hint', onclick: () => { hint.hidden = !hint.hidden; }, text: 'Hint' }),
      h('button', { type: 'button', class: 'solution', onclick: () => showSolution(), text: 'Show solution' }),
      h('button', { type: 'button', class: 'reset', onclick: () => reset(), text: 'Start again' }),
      nextButton),
    hint,
    result);

  host.append(h('div', { class: 'learn' }, list, h('div', { class: 'level-column' }, picker, main)));

  if (level.kind === 'program' || level.kind === 'encode') {
    const code = h('textarea', { class: 'code', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'your program', rows: 16 });
    const saved = store.get(`draft:${level.id}`);
    code.value = typeof saved === 'string' ? saved : level.starter;
    code.addEventListener('input', () => store.set(`draft:${level.id}`, code.value));
    const replace = (text) => { code.value = text; store.set(`draft:${level.id}`, text); result.textContent = ''; };
    work.append(code);
    if (level.kind === 'program') {
      work.append(h('p', {},
        h('button', { type: 'button', class: 'try', onclick: () => go(`computer/lesson-${level.id}`), text: 'Watch it run on the computer →' })));
    }
    attempt = () => code.value;
    showSolution = () => replace(level.solution);
    reset = () => replace(level.starter);
  } else {
    const start = level.start || { parts: [], wires: [] };
    const saved = store.get(`draft:${level.id}`);
    const editor = new Editor(work, {
      lib: library, parts: level.parts, inputs: level.inputs, outputs: level.outputs,
      circuit: usableCircuit(library, level.inputs, level.outputs, saved) ? saved : start,
      onChange: (circuit) => { store.set(`draft:${level.id}`, circuit); result.textContent = ''; },
    });
    const replace = (circuit) => { editor.load(circuit, { remember: true }); store.set(`draft:${level.id}`, editor.circuit()); result.textContent = ''; };
    attempt = () => editor.circuit();
    showSolution = () => replace(level.solution);
    reset = () => replace(start);
  }
}
