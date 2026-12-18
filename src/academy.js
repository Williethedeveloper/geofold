import { installFeedback } from './feedback.js';
import { startStudio } from './main.js';
import { hydrate } from './icons.js';
import { tracks, byId, calculate, cellsFor, csv, ipynb } from './curriculum.js';
import { chart } from './lab-chart.js';
import { createKernel } from './python.js';
import terrain from './terrain.webp?inline';
import fold from './fold.webp?inline';
import seismic from './seismic.webp?inline';
import ore from './ore.webp?inline';
import ml from './ml.webp?inline';
import './academy.css';

const art = { fold, seismic, ore, ml };
const $ = (id) => document.getElementById(id);
const hub = $('campus');
const I = (name) => `<i data-icon="${name}"></i>`;
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const link = (url, label, icon = '', cls = 'lineBtn') =>
  `<a class="${cls}" href="#/${url}">${icon ? I(icon) : ''}${esc(label)}</a>`;
const btn = (action, label, icon = '', cls = 'lineBtn') =>
  `<button type="button" class="${cls}" data-do="${action}">${icon ? I(icon) : ''}${esc(label)}</button>`;
const action = (id, title, icon) =>
  `<button type="button" title="${title}" class="toolBtn" data-do="${id}">${I(icon)}</button>`;
const today = () =>
  new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const date = (v) =>
  new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const identity = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const storeKey = 'geofold.learning.v1';
let state = { name: 'Student', courses: {}, books: [], projects: [], assignments: [], drafts: {}, last: '' };
let failedSave = false,
  studio,
  activeBook,
  kernel,
  busy = false,
  unloadPage = () => {},
  page = '',
  item = '',
  track,
  assignment,
  studioReturn = '',
  openedStudio = false;
try {
  Object.assign(state, JSON.parse(localStorage.getItem(storeKey) || '{}'));
} catch {
  failedSave = true;
}
function save() {
  try {
    localStorage.setItem(storeKey, JSON.stringify(state));
    failedSave = false;
  } catch {
    failedSave = true;
  }
  if ($('storageNotice')) $('storageNotice').hidden = !failedSave;
}
function download(name, body, type = 'application/json') {
  const node = document.createElement('a');
  const url = URL.createObjectURL(new Blob([body], { type }));
  node.href = url;
  node.download = name;
  node.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const nav = [
  ['', 'Dashboard', 'LayoutDashboard'],
  ['learning', 'My Learning', 'BookOpen'],
  ['courses', 'Course Catalogue', 'Library'],
  ['labs', 'Virtual Laboratories', 'FlaskConical'],
  ['books', 'Python Notebooks', 'FileCode2'],
  ['studio', '3D Studio', 'Box'],
  ['datasets', 'Dataset Library', 'Database'],
  ['assistant', 'GeoGPT', 'Sparkles'],
  ['projects', 'Projects & Portfolio', 'FolderKanban'],
  ['lecturer', 'Lecturer Workspace', 'GraduationCap'],
];
const section = (name, more = '') => `<div class="groupHead"><h2>${esc(name)}</h2>${more}</div>`;
const row = (path, name, meta, icon, tail = '') =>
  `<a class="rowLink" href="#/${path}"><span class="squareIcon">${I(icon)}</span><span><strong>${esc(name)}</strong><small>${esc(meta)}</small></span>${tail}</a>`;
const smallTag = (i, text) => `<span class="tagLine">${I(i)}${esc(text)}</span>`;
const tag = (text) => `<span class="courseTag">${esc(text)}</span>`;
const panel = (s, extra = '') => `<div class="sheet ${extra}">${s}</div>`;
const crumbs = (url, text) => link(url, text, '', 'simpleLink');
const empty = (icon, title, desc, cta) =>
  panel(`<span class="squareIcon">${I(icon)}</span><h2>${title}</h2><p>${desc}</p>${cta}`, 'emptyHub');
const courseOf = (t) => state.courses[t.id] || { checks: [], lab: false };
const count = (t) => courseOf(t).checks.length + Number(courseOf(t).lab);
const progress = (t) =>
  `<div class="advance"><progress max="3" value="${count(t)}"></progress>${count(t)} of 3</div>`;
function begin(t) {
  state.last = t.id;
  state.courses[t.id] ??= { checks: [], lab: false };
  save();
  return state.courses[t.id];
}
const draftKey = (t) => (assignment ? tasksUrl(assignment) : t.id);
const tasksUrl = (a) =>
  'task/' + a.track + '?' + new URLSearchParams({ title: a.title, due: a.due, brief: a.brief }).toString();
function topography() {
  const paths = [];
  for (let n = 0; n < 34; n++) {
    const r = 45 + n * 15;
    paths.push(
      `<ellipse rx="${r * 1.16}" ry="${r * 0.82}" transform="translate(${788 + n * 1.8} ${49 + Math.sin(n * 0.26) * 27}) rotate(-34)"/>`,
    );
  }
  return `<svg class="contours" viewBox="0 0 1100 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs><filter id="topomap" x="-45%" y="-70%" width="190%" height="240%"><feTurbulence type="fractalNoise" baseFrequency=".0036 .0052" numOctaves="2" seed="28" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="178" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
  <g fill="none" stroke="currentColor" stroke-width="1" filter="url(#topomap)">${paths.join('')}</g></svg>`;
}
function dashboard() {
  const t = byId(state.last) || tracks[0],
    joined = state.courses[t.id];
  const recent = state.projects[0];
  return `<div class="heroCourse">
    ${topography()}<img class="mountain" alt="Geological cutaway with folded strata beneath a mountain valley" src="${terrain}">
    <div class="heroCopy"><div class="kicker">${I('BookOpen')}${!joined ? 'Featured course' : count(t) === 3 ? 'Completed course' : 'Continue learning'}</div>
    <h2>${t.title}</h2>
    <p>${t.intro}</p>
    <div class="heroDetails">${smallTag('Clock3', t.minutes + ' min')}${smallTag('BookOpen', '2 lessons')}${smallTag('FlaskConical', '1 lab')}</div>
    ${link('course/' + t.id, !joined ? 'Start course' : count(t) === 3 ? 'Review course' : 'Resume course', 'Play', 'heroBtn')}
    ${joined ? `<span class="heroProgress">${count(t)} of 3 complete</span>` : ''}</div></div>
    ${section('Virtual Laboratories', crumbs('labs', 'View all labs'))}${labCards()}
    ${section('Quick access')}
    <div class="threeGrid shortcuts">
    ${row('books', 'Python Notebooks', 'Write and run code', 'FileCode2')}
    ${row('studio', '3D Studio', 'Explore formations', 'Box')}
    ${row('datasets', 'Dataset Library', 'Browse sample data', 'Database')}
    </div>
    ${recent ? section('Recent project', crumbs('projects', 'View portfolio')) + projectEntry(recent) : ''}`;
}
function labCards(full = false) {
  return `<div class="${full ? 'twoGrid' : 'labGrid'}">${tracks
    .map(
      (t) => `<a class="labTile ${t.id}" href="#/lab/${t.id}">
    <img src="${art[t.id]}" alt=""><div><span class="labGlyph">${I(t.icon)}</span><strong>${t.name}</strong>
    <small>${t.experiment}</small>${full ? `<p>${t.intro}</p><b>Open lab</b>` : ''}</div></a>`,
    )
    .join('')}</div>`;
}
function courseCards(list) {
  return `<div class="twoGrid">${list
    .map(
      (t) => `<a class="labTile" href="#/course/${t.id}"><img alt="" src="${art[t.id]}"><div>
    <span class="labGlyph">${I(t.icon)}</span>${tag(t.name)}<h2>${t.title}</h2><p>${t.intro}</p><div class="flow">${smallTag('Clock3', t.minutes + ' min')}${smallTag('BookOpen', '2 lessons')}${smallTag('FlaskConical', '1 lab')}</div>
    ${state.courses[t.id] ? progress(t) : '<b>Start course</b>'}</div></a>`,
    )
    .join('')}</div>`;
}
function learning() {
  const list = tracks.filter((t) => state.courses[t.id]);
  return (
    (list.length
      ? courseCards(list)
      : empty(
          'BookOpen',
          'Start your first course',
          'Complete two lessons and a practical lab at your own pace.',
          link('courses', 'Browse courses', 'Library', 'solidBtn'),
        )) +
    section('Assignments') +
    (state.assignments.some((a) => a.received)
      ? state.assignments
          .filter((a) => a.received)
          .map((a) =>
            row(tasksUrl(a), a.title, byId(a.track).name + (a.due ? ' · Due ' + a.due : ''), 'ClipboardList'),
          )
          .join('')
      : panel('Open a link from your lecturer to add a lab assignment here.'))
  );
}
function course(t, step) {
  const c = begin(t);
  const next = [0, 1].find((i) => !c.checks.includes(i));
  const n = step ?? next ?? (c.lab ? 0 : 2);
  const [name, p, q, question, answers, answer, reason] = t.lessons[n] || [];
  const ok = c.checks.includes(n);
  const lessons = [...t.lessons.map((l) => l[0]), t.experiment];
  return `<div class="split"><div class="sheet"><div class="flow">${tag(t.name)}${smallTag('Clock3', t.minutes + ' min')}</div><h2>${t.title}</h2>${progress(t)}
  ${lessons.map((title, i) => btn('step-' + i, title, (i === 2 ? c.lab : c.checks.includes(i)) ? 'CheckCircle2' : i === 2 ? 'FlaskConical' : 'BookOpen', 'stepBtn ' + (i === n ? 'current' : ''))).join('')}
  ${count(t) === 3 ? '<p class="success">All activities completed</p>' : ''}</div>
  ${
    n === 2
      ? panel(
          `<h2>${t.experiment}</h2><p>${t.task}</p><p>Save a lab report to complete this practical.</p>${link('lab/' + t.id, 'Open laboratory', 'FlaskConical', 'solidBtn')}`,
        )
      : panel(
          `<h2>${name}</h2><p>${p}</p><p>${q}</p><hr><h3>Check your understanding</h3><p>${question}</p>
    ${answers.map((text, i) => btn('answer-' + n + '-' + i, text, ok && answer === i ? 'CheckCircle2' : '', 'choice ' + (ok && answer === i ? 'correct' : ''))).join('')}
    <div role="status" id="feedback" tabindex="-1">${ok ? '<p class="success">Correct. ' + reason + '</p>' : ''}</div>${ok ? btn('step-' + (n + 1), n ? 'Go to practical' : 'Next lesson', 'Check', 'solidBtn') : ''}`,
          'lessonSheet',
        )
  }
    </div>`;
}
function dataTable(t) {
  return `<div class="tableScroll"><table><thead><tr>${t.columns.map((c) => '<th>' + c + '</th>').join('')}</tr></thead><tbody>${t.data.map((r) => '<tr>' + r.map((v) => '<td>' + v + '</td>').join('') + '</tr>').join('')}</tbody></table></div>`;
}
function datasets() {
  return tracks
    .map((t) =>
      panel(
        `<div class="flow apart"><h2>${t.sample}</h2>${tag(t.data.length + ' samples')}</div><p>${t.note}</p><div class="flow">${btn('csv-' + t.id, 'Download CSV', 'Download') + link('book/' + t.id, 'Open in Python', 'Code2') + link('lab/' + t.id, 'Run lab', 'FlaskConical')}</div>
  <details><summary>Preview dataset ${I('ChevronDown')}</summary>${dataTable(t)}</details>`,
        'setPanel',
      ),
    )
    .join('');
}
function lab(t) {
  const draft = state.drafts[draftKey(t)] || {};
  const values = draft.values || t.controls.map((c) => c[5]);
  return `${assignment ? panel(`${tag('Assignment')}<h2>${esc(assignment.title)}</h2><p>${esc(assignment.brief)}</p>${assignment.due ? smallTag('CalendarDays', 'Due ' + assignment.due) : ''} `, 'assignment') : ''}
    <div class="labWork"><div>
    ${panel(`<div class="flow apart"><h2>${t.experiment}</h2>${tag('Synthetic data')}</div><div id="plot"></div>
    <div class="flow">${link('book/' + t.id, 'Open in Python', 'Code2')}${t.id === 'fold' ? link('studio', '3D Studio', 'Box') + link('rebuild', 'Rebuild an anticline', 'Mountain', 'solidBtn') : ''}${btn('csv-' + t.id, 'CSV', 'Download')}</div>
    <details><summary>Survey data ${I('ChevronDown')}</summary><p>${t.note}</p>${dataTable(t)}</details>`)}
    </div><div>
    ${panel(
      `<h3>Experiment controls</h3>${t.controls
        .map(
          ([k, unit, min, max, step], i) => `<label class="labSlider">${k}<output id="result${i}"></output>
    <input type="range" min="${min}" max="${max}" step="${step}" value="${values[i]}" id="labInput${i}"></label>`,
        )
        .join('')}${btn('resetLab', 'Reset', 'RotateCcw', 'simpleLink')}`,
    )}
    ${panel(`<h3>Field task</h3><p>${t.task}</p><form id="reportForm"><div class="flow apart"><strong id="reportName">${esc(state.name)}</strong>${btn('profile', 'Edit name', 'Pencil', 'simpleLink')}</div><label>Your interpretation<textarea required maxlength="3000" id="finding" rows="4" placeholder="Use your results to support your answer.">${esc(draft.finding)}</textarea></label>
      <button type="submit" class="solidBtn">${I('Save')}Save lab report</button></form><p class="subtle">Saved reports include your profile name, settings, results and interpretation.</p>${link('course/' + t.id, 'View course', 'BookOpen', 'simpleLink')}`)}</div></div>`;
}
function labActions(t) {
  const inputs = t.controls.map((_, i) => $('labInput' + i)),
    finding = $('finding');
  function redraw() {
    const values = inputs.map((input) => Number(input.value));
    inputs.forEach((el, i) => {
      el.style.setProperty('--v', ((el.value - el.min) / (el.max - el.min)) * 100 + '%');
      $('result' + i).textContent = el.value + t.controls[i][1];
    });
    const result = calculate(t, values);
    $('plot').innerHTML = chart(t, values, result) + metricsHtml(result.metrics);
    state.drafts[draftKey(t)] = { values, finding: finding.value };
    save();
  }
  inputs.forEach((input) => (input.oninput = redraw));
  redraw();
  finding.oninput = () => {
    state.drafts[draftKey(t)].finding = finding.value;
    finding.setCustomValidity('');
    save();
  };
  $('reportForm').onsubmit = (e) => {
    e.preventDefault();
    if (!finding.value.trim()) {
      finding.setCustomValidity('Write an interpretation first.');
      finding.reportValidity();
      return;
    }
    const c = begin(t);
    c.lab = true;
    const p = {
      id: identity(),
      track: t.id,
      student: state.name,
      date: Date.now(),
      ...state.drafts[draftKey(t)],
      assignment,
    };
    delete state.drafts[draftKey(t)];
    state.projects.unshift(p);
    save();
    location.hash = '/report/' + p.id;
  };
}
const metricsHtml = (metrics) =>
  `<div class="metrics">${metrics.map(([k, v]) => `<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('')}</div>`;

function notebooks() {
  return `<div class="flow apart"><p>Run Python cells in your browser and export your work to Jupyter.</p>${btn('newBook', 'New notebook', 'Plus', 'solidBtn')}</div>
  ${state.books.length ? section('My notebooks') + state.books.map((b) => row('book/' + b.id, b.name, 'Updated ' + date(b.updated), 'NotebookText')).join('') : ''}
  ${section('Lab notebooks')}<div class="twoGrid">
  ${tracks.map((t) => row('book/' + t.id, t.sample, t.name, t.icon)).join('')}</div>`;
}
function notebook(id) {
  activeBook = state.books.find((b) => b.id === id);
  if (!activeBook) {
    const t = byId(id);
    if (!t)
      return empty(
        'NotebookText',
        'Notebook unavailable',
        'Check your notebooks on this device.',
        link('books', 'My notebooks'),
      );
    activeBook = { id: t.id, name: t.sample, updated: Date.now(), cells: cellsFor(t) };
    state.books.unshift(activeBook);
    save();
  }
  return `<div class="flow apart">${crumbs('books', 'All notebooks')}${byId(id) ? crumbs('lab/' + id, 'Open related lab') : ''}</div>
    <div class="sheet bookHeader"><input class="bookName" aria-label="Notebook name" id="bookName" maxlength="90" value="${esc(activeBook.name)}">
    <div class="flow">${btn('runAll', 'Run all', 'Play', 'solidBtn') + btn('stopRun', 'Stop', 'Square') + btn('restart', 'Restart', 'RefreshCw') + btn('exportBook', 'Download .ipynb', 'Download') + action('deleteBook', 'Delete notebook', 'Trash2')}</div>
    <p class="subtle">The first run downloads Python from jsDelivr. Cells share variables until you leave or restart. Only run code you trust.</p>
    <div class="kernelBar" id="kernelStatus" role="status">Python 3 · Ready to start</div></div>
    <div id="cells"></div><div class="flow">${btn('addCell', 'Add code cell', 'Plus')}${byId(id) ? btn('restoreBook', 'Restore example', 'RotateCcw') : ''}</div>`;
}
function bookActions() {
  const book = activeBook;
  function persist() {
    book.updated = Date.now();
    save();
  }
  $('bookName').oninput = (e) => {
    book.name = e.target.value.trim() || 'Untitled notebook';
    persist();
  };
  const cell = (
    code,
    i,
  ) => `<div class="sheet codeCell" id="cell${i}"><div class="flow apart"><span class="promptNumber" id="exec${i}">[ ]</span>
    <div class="flow">${btn('run-' + i, 'Run', 'Play', 'runCell') + action('drop-' + i, 'Delete cell', 'Trash2')}</div></div>
    <textarea aria-label="Python cell ${i + 1}" autocorrect="off" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="40000" rows="${Math.min(20, Math.max(3, code.split('\n').length))}" id="code${i}">${esc(code)}</textarea>
    <pre id="out${i}" hidden></pre></div>`;
  function add(i) {
    $('cells').insertAdjacentHTML('beforeend', cell(book.cells[i], i));
    hydrate($('cell' + i));
    const el = $('code' + i);
    el.oninput = () => {
      book.cells[i] = el.value;
      $('exec' + i).textContent = '[ ]';
      $('out' + i).hidden = true;
      persist();
    };
    el.onkeydown = (e) => {
      if (e.key === 'Enter' && (e.shiftKey || e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        run([i]);
      }
    };
  }
  function redraw() {
    $('cells').replaceChildren();
    book.cells.forEach((_, i) => add(i));
  }
  function running(flag) {
    busy = flag;
    hub
      .querySelectorAll('.codeCell button,.bookHeader button,[data-do="addCell"],[data-do="restoreBook"]')
      .forEach((el) => (el.disabled = flag));
    hub.querySelectorAll('.codeCell textarea').forEach((el) => (el.readOnly = flag));
    hub.querySelector('[data-do="stopRun"]').disabled = !flag;
  }
  let disposed = false;
  async function run(indices) {
    if (busy) return;
    running(true);
    const msg = $('kernelStatus');
    try {
      let starting = !kernel || kernel.closed;
      if (indices.length > 1)
        for (const i of indices) {
          $('exec' + i).textContent = '[ ]';
          $('out' + i).hidden = true;
        }
      if (starting) kernel = createKernel();
      for (const i of indices) {
        const out = $('out' + i);
        out.hidden = true;
        $('exec' + i).textContent = '[*]';
        msg.textContent = starting ? 'Loading Python…' : 'Running cell ' + (i + 1) + '…';
        const result = await kernel.run(book.cells[i], () => {
          msg.textContent = 'Running cell ' + (i + 1) + '…';
        });
        if (disposed) return;
        starting = false;
        $('exec' + i).textContent = result.count ? '[' + result.count + ']' : '[ ]';
        out.hidden = false;
        out.textContent = result.output || 'Cell completed without output.';
        out.classList.toggle('codeError', result.failed);
        msg.textContent = result.failed
          ? 'Execution stopped. Review the cell output.'
          : 'Python 3 · Cell ' + (i + 1) + ' complete';
        if (result.failed) break;
      }
    } catch {
      msg.textContent = 'Unable to start Python. Restart the session or download the notebook.';
    } finally {
      if (!disposed) running(false);
    }
  }
  function reset() {
    kernel?.stop();
    kernel = null;
  }
  redraw();
  running(false);
  $('canvasHub').onclick = (e) => {
    const id = e.target.closest('[data-do]')?.dataset.do || '';
    if (id.startsWith('run-')) run([Number(id.slice(4))]);
    if (id === 'runAll') run(book.cells.map((_, i) => i));
    if (id === 'restart' || id === 'stopRun') {
      reset();
      if (id === 'restart') {
        redraw();
        $('kernelStatus').textContent = 'Session cleared. Run the cells from the top.';
      }
    }
    if (id === 'addCell') {
      book.cells.push('');
      persist();
      add(book.cells.length - 1);
      $('code' + (book.cells.length - 1)).focus();
    }
    if (id.startsWith('drop-') && confirm('Delete this cell?')) {
      book.cells.splice(Number(id.slice(5)), 1);
      if (!book.cells.length) book.cells.push('');
      redraw();
      persist();
    }
    if (id === 'restoreBook' && confirm('Replace the edited cells with the original example?')) {
      reset();
      book.cells = cellsFor(byId(book.id));
      redraw();
      persist();
      $('kernelStatus').textContent = 'Original example restored.';
    }
    if (id === 'exportBook')
      download(
        book.name.replace(/[^\w -]/g, '_') + '.ipynb',
        JSON.stringify(ipynb(book.name, book.cells), null, 2),
      );
    if (id === 'deleteBook' && confirm('Delete this notebook and its saved changes?')) {
      state.books = state.books.filter((b) => b !== book);
      save();
      location.hash = '/books';
    }
  };
  unloadPage = () => {
    disposed = true;
    reset();
    busy = false;
    activeBook = null;
  };
}

function projectEntry(p) {
  const t = byId(p.track);
  return row(
    'report/' + p.id,
    p.assignment?.title || t.experiment,
    p.student + ' · ' + date(p.date) + ' · ' + t.name,
    t.icon,
  );
}
function projects() {
  return `<div class="flow apart"><p>Your lab reports and saved investigations on this device.</p>${link('labs', 'Open a lab', 'FlaskConical', 'solidBtn')}</div>${section('Lab reports')}
    ${state.projects.length ? state.projects.map(projectEntry).join('') : empty('FolderKanban', 'Your portfolio starts here', 'Complete a virtual lab and save your observations to create a report.', link('labs', 'Browse laboratories'))}
    ${state.books.length ? section('Python projects', crumbs('books', 'My notebooks')) + state.books.map((b) => row('book/' + b.id, b.name, b.cells.length + ' code cells', 'FileCode2')).join('') : ''}`;
}
function report(p, review = false) {
  const t = byId(p.track),
    result = calculate(t, p.values);
  return panel(
    `<div class="flow apart">${tag(t.name)}${smallTag('CalendarDays', date(p.date))}</div>
    <h2>${esc(p.assignment?.title || t.experiment)}</h2><p>${esc(p.student)} · ${t.experiment} · Synthetic data</p>
    <h3>Task</h3><p class="preserve">${esc(p.assignment?.brief || t.task)}</p>
    <p>${t.controls.map(([k, u], i) => k + ' ' + Number(p.values[i]) + u).join(' · ')}</p>
    ${chart(t, p.values, result)}${metricsHtml(result.metrics)}
    <h3>Interpretation</h3><p class="preserve">${esc(p.finding)}</p>
    ${
      review
        ? '<p class="subtle">This file is student-supplied. Check the reasoning against the recalculated results.</p>'
        : `<div class="flow">${btn('exportReport', 'Download report', 'Download', 'solidBtn') + btn('printReport', 'Print or save PDF', 'FileText') + link('course/' + t.id, 'View course', 'BookOpen') + action('deleteReport', 'Delete report', 'Trash2')}</div>
    <p class="subtle">Send the downloaded JSON file to your lecturer for review.</p>`
    }`,
    'reportPage',
  );
}
function lecturer() {
  const made = state.assignments.filter((a) => !a.received);
  return `<div class="twoGrid"><div>${panel(`<h2>Create a lab assignment</h2>
    <p>Generate a link that opens the chosen experiment with your instructions.</p>
    <form id="briefForm"><label>Assignment title<input type="text" name="title" maxlength="90" placeholder="Fold profile interpretation" required></label>
    <label>Laboratory<select name="track">${tracks.map((t) => `<option value="${t.id}">${t.name}</option>`).join('')}</select></label>
    <label>Instructions<textarea name="brief" rows="4" required maxlength="800">${tracks[0].task}</textarea></label>
    <label>Due date (optional)<input type="date" name="due"></label>
    <button class="solidBtn">${I('Share2')}Create link</button></form>
    <p class="subtle">Anyone with the link can read the instructions. Leave out student details. Private sites still require access.</p>`)}</div>
    <div>${panel(`<h2>Review a submission</h2><p>Ask students to send the JSON file from their portfolio. Open it here to review their observations and recalculate the results.</p>
      <label class="lineBtn filePicker">${I('Upload')}Open report<input type="file" id="reportFile" accept=".json,application/json"></label><p role="alert" id="fileError"></p>`)}
    ${panel(`<h2>Teach in 3D</h2><p>Open the fold model and choose Present for a full-screen class demonstration.</p>${link('studio', 'Open 3D Studio', 'Presentation')} ${link('rebuild', 'Rebuild an anticline', 'Mountain')}`)}</div></div>
    ${document.querySelector('meta[name=geofold-owner]') ? panel('<h2>Platform feedback</h2><p>Review student ratings and export responses privately.</p><a class="lineBtn" href="/feedback">View responses</a>') : ''}
    ${section('Created assignments')}${
      made.length
        ? made
            .map((a) =>
              panel(
                `<div class="flow apart"><h3>${esc(a.title)}</h3>${tag(byId(a.track).name)}</div><p class="preserve">${esc(a.brief)}</p>
    <div class="flow">${btn('share-' + a.id, 'Copy link', 'Copy') + link(tasksUrl(a), 'View assignment', 'ClipboardList')}${a.due ? smallTag('CalendarDays', 'Due ' + a.due) : ''}${action('deleteTask-' + a.id, 'Delete local assignment', 'Trash2')}</div>`,
                'setPanel',
              ),
            )
            .join('')
        : panel('Your assignments will appear here.')
    }`;
}
function lecturerActions() {
  const form = $('briefForm');
  const fields = form.elements;
  fields.track.onchange = () => {
    if (tracks.some((t) => t.task === fields.brief.value)) fields.brief.value = byId(fields.track.value).task;
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const a = { ...Object.fromEntries(new FormData(form)), id: identity() };
    if (!a.title.trim() || !a.brief.trim())
      return popup('Assignment details', '<p>Enter a title and your instructions.</p>');
    state.assignments.unshift(a);
    save();
    render();
    shareTask(a);
  };
  $('reportFile').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const error = $('fileError');
    try {
      if (file.size > 60000) throw Error();
      const p = JSON.parse(await file.text()),
        t = byId(p.track);
      if (
        !t ||
        !Array.isArray(p.values) ||
        p.values.length !== t.controls.length ||
        !Number.isFinite(p.date) ||
        typeof p.finding !== 'string' ||
        typeof p.student !== 'string'
      )
        throw Error();
      t.controls.forEach(([, u, min, max, step], i) => {
        const n = p.values[i];
        if (
          !Number.isFinite(n) ||
          n < min ||
          n > max ||
          Math.abs((n - min) / step - Math.round((n - min) / step)) > 0.0001
        )
          throw Error();
      });
      if (!error.isConnected) return;
      error.textContent = '';
      popup('Submission review', report(p, true));
    } catch {
      error.textContent = 'Select a valid GeoFold lab report in JSON format.';
    }
    e.target.value = '';
  };
}
function shareTask(a) {
  const url = location.href.split('#')[0] + '#/' + tasksUrl(a);
  popup(
    'Assignment link',
    `<p>Share this link with your students. Their work stays on their devices until they send you a downloaded report.</p>
    <input aria-label="Assignment link" id="linkBox" type="text" readonly value="${esc(url)}">
    <button id="copyTask" class="solidBtn">${I('Copy')}Copy link</button><p role="status" id="copyMsg">${location.protocol === 'file:' ? 'Open the hosted version to create a link for other devices.' : ''}</p>`,
  );
  $('copyTask').onclick = async () => {
    const box = $('linkBox'),
      msg = $('copyMsg');
    box.select();
    try {
      await navigator.clipboard.writeText(url);
      msg.textContent = 'Copied to clipboard.';
    } catch {
      msg.textContent = 'Copy the selected link using your device.';
    }
  };
}

function popup(title, content) {
  $('panelHubTitle').textContent = title;
  const body = $('hubPopupBody');
  body.innerHTML = content;
  hydrate(body);
  if (!$('hubPopup').open) $('hubPopup').showModal();
}
function search() {
  popup(
    'Search GeoFold',
    `<input type="search" id="findHub" aria-label="Search GeoFold" placeholder="Search courses, labs, notebooks…"><div id="hubMatches"></div>`,
  );
  const results = [
    ['rebuild', 'Rebuild an anticline', '3D Studio · Structural geology', 'Mountain'],
    ...tracks.flatMap((t) => [
      ['course/' + t.id, t.title, 'Course · ' + t.name, 'BookOpen'],
      ['lab/' + t.id, t.name, 'Laboratory · ' + t.experiment, t.icon],
      ['book/' + t.id, t.sample, 'Python notebook · ' + t.name, 'Code2'],
      ['datasets', t.sample, 'Dataset · ' + t.name, 'Database'],
    ]),
    ...state.books
      .filter((b) => !byId(b.id))
      .map((b) => ['book/' + b.id, b.name, 'My notebook', 'NotebookText']),
    ...state.projects.map((p) => [
      'report/' + p.id,
      p.assignment?.title || byId(p.track).experiment,
      'Lab report · ' + p.student,
      'FileText',
    ]),
    ...nav.map(([url, name, icon]) => [url, name, 'Workspace', icon]),
  ];
  const input = $('findHub');
  input.oninput = () => {
    const query = input.value.toLowerCase().trim();
    const hits = results.filter(([, title, detail]) => (title + ' ' + detail).toLowerCase().includes(query));
    $('hubMatches').innerHTML =
      hits.map((r) => row(...r)).join('') || '<p>No matches. Try a course or laboratory name.</p>';
    hydrate($('hubMatches'));
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') $('hubMatches').querySelector('a')?.click();
  };
  input.oninput();
  input.focus();
}
function profile() {
  popup(
    'Your learning profile',
    `<form id="profileForm"><label>Display name<input id="profileName" type="text" required maxlength="64" value="${esc(state.name)}"></label>
    <p>New reports include this name. Progress, notebooks, reports and assignments are saved in this browser on this site. Download your work before switching devices or clearing browser storage.</p>
    <button class="solidBtn">Save profile</button></form>`,
  );
  $('profileForm').onsubmit = (e) => {
    e.preventDefault();
    state.name = $('profileName').value.trim() || 'Student';
    save();
    if ($('reportName')) $('reportName').textContent = state.name;
    $('displayName').textContent = state.name;
    $('avatarHub').textContent = state.name.charAt(0).toUpperCase();
    $('hubPopup').close();
  };
}
function help() {
  popup(
    'Learning guide',
    `<h3>Work through a course</h3><p>Answer both lesson questions and save a practical report. My Learning tracks all three activities in this browser.</p>
  <h3>Run Python</h3><p>Choose a sample notebook, then Run all to start Python. The first run needs internet access. Edit a cell and press Shift + Enter to run it again. Download the notebook to keep a Jupyter copy.</p>
  <h3>Explore the Studio</h3><p>Select 3D Studio for maps, cross-sections and layer controls. Choose Rebuild an anticline to model an outcrop map from two field readings. GeoGPT opens the model picker. Select the GeoFold logo to return here.</p>
  <h3>Send work to a lecturer</h3><p>Set your display name in your profile. Open the assignment link, save a report and send the exported JSON file to your lecturer.</p>${location.protocol.startsWith('http') ? '<a href="./GeoFold.html" download class="lineBtn">Download offline edition</a>' : ''}`,
  );
}
function drawShell(title, active, body) {
  const labs = active === 'labs';
  const menu = nav
    .map(
      (
        [url, name, icon],
        i,
      ) => `${i === 0 ? '<div class="menuGroup">Learning</div>' : i === 4 ? '<div class="menuGroup">Tools &amp; resources</div>' : i === 9 ? '<div class="menuGroup">Teaching</div>' : ''}
    <div class="navRow${url === active ? ' picked' : ''}"><a href="#/${url}" ${url === active ? 'aria-current="page"' : ''}>${I(icon)}${name}</a>${url === 'labs' ? `<button data-do="expandLabs" title="Toggle laboratory list" aria-controls="labChildren" aria-expanded="${labs}">${I('ChevronDown')}</button>` : ''}</div>
    ${url === 'labs' ? `<div id="labChildren" ${labs ? '' : 'hidden'}>${tracks.map((t) => link('lab/' + t.id, t.name, '', track === t ? 'selectedChild' : '')).join('')}</div>` : ''}`,
    )
    .join('');
  hub.innerHTML = `<div id="shieldHub" data-do="menu" hidden></div>
  <div id="sideHub" role="navigation" aria-label="GeoFold">
  <div class="hubBrand"><a href="#/" aria-label="GeoFold dashboard">${$('backToHub').innerHTML}</a>${action('menu', 'Close menu', 'X')}</div>
  <div class="linkStack">${menu}</div>
  <div class="hubFoot">${btn('helpHub', 'Help & resources', 'CircleHelp', 'footLink')}</div>
  </div><div class="hubScreen">
  <div class="topHub">${action('menu', 'Open menu', 'Menu')}
  <a class="compactBrand" aria-label="GeoFold dashboard" href="#/">${$('backToHub').innerHTML}</a>
  <button data-do="search" class="searchHub" aria-label="Search GeoFold">${I('Search')}<span>Search courses, labs, and more…</span><kbd>⌘ K</kbd></button>
  <div class="topRight">${action('helpHub', 'Learning guide', 'CircleHelp')}
  <button class="accountHub" data-do="profile" aria-label="Edit profile"><span id="avatarHub">${esc(state.name.charAt(0).toUpperCase())}</span><strong id="displayName">${esc(state.name)}</strong>${I('ChevronDown')}</button></div></div>
  <div id="canvasHub" role="main">
  <div class="headingHub"><h1>${esc(title)}</h1>${!page ? smallTag('CalendarDays', today()) : page === 'course' ? crumbs('learning', 'My Learning') : page === 'report' ? crumbs('projects', 'All projects') : ['lab', 'task'].includes(page) ? crumbs('labs', 'All laboratories') : ''}</div>
  <p role="alert" id="storageNotice" ${failedSave ? '' : 'hidden'}>Storage unavailable or full. Download your work before leaving.</p>
  ${body}
  </div></div>
  <dialog id="hubPopup" aria-labelledby="panelHubTitle"><div class="flow apart"><h2 id="panelHubTitle"></h2>${action('dismiss', 'Close', 'X')}</div><div id="hubPopupBody"></div></dialog>`;
  hydrate(hub);
  if (!/Mac|iPhone|iPad/.test(navigator.platform)) hub.querySelector('kbd').textContent = 'Ctrl K';
}
function sheetCourse(n) {
  $('canvasHub').querySelector('.split').outerHTML = course(track, n);
  hydrate($('canvasHub'));
}
function menu(open) {
  $('sideHub').classList.toggle('showSide', open);
  $('shieldHub').hidden = !open;
  const compact = window.matchMedia('(max-width: 960px)').matches;
  if (compact) $('sideHub').inert = !open;
  hub.querySelector('.hubScreen').inert = compact && open;
  if (open) $('sideHub').querySelector('button').focus();
}
hub.addEventListener('click', (e) => {
  const anchor = e.target.closest('a');
  if (anchor) {
    $('hubPopup')?.close();
    menu(false);
    if (anchor.hash === location.hash) e.preventDefault();
    return;
  }
  const el = e.target.closest('[data-do]');
  if (!el) return;
  const id = el.dataset.do;
  if (id === 'menu') return menu($('shieldHub').hidden);
  if (id === 'dismiss') return $('hubPopup').close();
  if (id === 'helpHub') return help();
  if (id === 'profile') return profile();
  if (id === 'search') return search();
  if (id === 'expandLabs') {
    const list = $('labChildren');
    list.hidden = !list.hidden;
    el.setAttribute('aria-expanded', String(!list.hidden));
  }
  if (id.startsWith('step-')) {
    sheetCourse(Number(id.slice(5)));
    window.scrollTo(0, 0);
  }
  if (id.startsWith('answer-')) {
    const [, n, i] = id.split('-').map(Number);
    const c = courseOf(track),
      lesson = track.lessons[n];
    if (lesson[5] === i) {
      if (!c.checks.includes(n)) c.checks.push(n);
      save();
      sheetCourse(n);
    } else {
      $('feedback').innerHTML = '<p class="mistake">Try again. ' + lesson[6] + '</p>';
    }
    $('feedback').focus();
  }
  if (id.startsWith('csv-')) {
    const t = byId(id.slice(4));
    download(t.id + '.csv', csv(t), 'text/csv');
  }
  if (id === 'resetLab') {
    track.controls.forEach((c, i) => ($('labInput' + i).value = c[5]));
    $('labInput0').oninput();
  }
  if (id === 'newBook') {
    const b = {
      id: identity(),
      name: 'Untitled notebook',
      cells: ['# Write your Python code here\n'],
      updated: Date.now(),
    };
    state.books.unshift(b);
    save();
    location.hash = '/book/' + b.id;
  }
  if (id === 'exportReport')
    download(
      'geofold-' + item + '.json',
      JSON.stringify(
        state.projects.find((p) => p.id === item),
        null,
        2,
      ),
    );
  if (id === 'printReport') window.print();
  if (id === 'deleteReport' && confirm('Delete this local report? Course progress will be kept.')) {
    state.projects = state.projects.filter((p) => p.id !== item);
    save();
    location.hash = '/projects';
  }
  if (id.startsWith('share-')) shareTask(state.assignments.find((a) => a.id === id.slice(6)));
  if (
    id.startsWith('deleteTask-') &&
    confirm('Remove this assignment from your list? Shared links will still work.')
  ) {
    state.assignments = state.assignments.filter((a) => a.id !== id.slice(11));
    save();
    render();
  }
  if (id === 'acceptTask') {
    if (!state.assignments.some((a) => a.received && tasksUrl(a) === tasksUrl(assignment)))
      state.assignments.unshift(assignment);
    save();
    render();
  }
});
function render() {
  unloadPage();
  unloadPage = () => {};
  const hash = location.hash.slice(1),
    [path, query] = hash.split('?');
  const params = new URLSearchParams(query);
  const model = hash.includes('=') && !hash.startsWith('/');
  [page = '', item = ''] = path.replace(/^\//, '').split('/');
  if (model) page = 'studio';
  window.scrollTo(0, 0);
  if (['studio', 'assistant', 'rebuild'].includes(page)) {
    const assistant = page === 'assistant';
    if (!openedStudio) {
      const from = hub.dataset.previous || '';
      studioReturn = from.startsWith('/lab/') || from.startsWith('/task/') ? from : '/';
    }
    openedStudio = true;
    hub.hidden = true;
    $('backToHub').href = '#' + studioReturn;
    $('backToHub').title = studioReturn === '/' ? 'Return to dashboard' : 'Return to lab';
    document.body.classList.add('inStudio');
    document.title = '3D Studio · GeoFold';
    const fresh = !studio;
    studio ??= startStudio();
    let target = model ? hash : fresh ? state.model : '';
    if (!model && track?.id === 'fold' && studioReturn !== '/' && state.drafts[draftKey(track)]) {
      const conf = new URLSearchParams(state.model || '');
      conf.set('plunge', state.drafts[draftKey(track)].values[0]);
      target = conf.toString();
    }
    if (page === 'rebuild') document.title = 'Rebuild an anticline · GeoFold';
    studio.enter(target, assistant, page === 'rebuild' ? params : null);
    return;
  }
  if (openedStudio) {
    const modelState = studio.leave();
    if (modelState) {
      state.model = modelState;
      save();
    }
    document.body.classList.remove('inStudio');
    openedStudio = false;
  }
  hub.hidden = false;
  hub.dataset.previous = hash;
  let active = page,
    html,
    title = nav.find(([p]) => p === page)?.[1];
  track = byId(item);
  assignment = null;
  if (page === 'courses') html = courseCards(tracks);
  if (page === 'learning') html = learning();
  if (page === 'labs') html = labCards(true);
  if (page === 'course' && track) {
    active = 'learning';
    title = track.name;
    html = course(track);
  }
  if ((page === 'lab' || page === 'task') && track) {
    title = track.name;
    active = 'labs';
    if (page === 'task' && params.get('title') && params.get('brief')) {
      const due = params.get('due');
      assignment = {
        id: identity(),
        track: track.id,
        title: params.get('title').slice(0, 90),
        brief: params.get('brief').slice(0, 800),
        due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : '',
        received: true,
      };
      if (!state.assignments.some((a) => a.received && tasksUrl(a) === tasksUrl(assignment))) {
        html =
          panel(`${tag('Assignment invitation')}<h2>${esc(assignment.title)}</h2><p class="preserve">${esc(assignment.brief)}</p>
        ${assignment.due ? '<p>Due ' + assignment.due + '</p>' : ''}<p class="subtle">Instructions come from this link. Check the sender before starting.</p>
        ${btn('acceptTask', 'Add to My Learning and start', 'BookOpen', 'solidBtn')}`);
      }
    }
    if (!html) html = lab(track);
  }
  if (page === 'datasets')
    html =
      '<p class="descriptionHub">Four synthetic teaching datasets. Preview the measurements, download a CSV or analyse them in a notebook.</p>' +
      datasets();
  if (page === 'books') html = notebooks();
  if (page === 'book') {
    title = 'Python Notebook';
    active = 'books';
    html = notebook(item);
  }
  if (page === 'projects') html = projects();
  if (page === 'report') {
    active = 'projects';
    title = 'Lab report';
    const found = state.projects.find((p) => p.id === item);
    html = found
      ? report(found)
      : empty(
          'FileText',
          'Report unavailable',
          'This report is stored on the device that created it.',
          link('projects', 'My projects'),
        );
  }
  if (page === 'lecturer') html = lecturer();
  if (!html) {
    active = page = '';
    title = 'Dashboard';
    html = dashboard();
  }
  document.title = title + ' · GeoFold';
  drawShell(title, active, html);
  menu(false);
  if ($('reportForm')) labActions(track);
  if (page === 'book' && activeBook) bookActions();
  if (page === 'lecturer') lecturerActions();
}
document.addEventListener('keydown', (e) => {
  if (hub.hidden || $('gfWizard')?.open) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    search();
  }
  if (e.key === 'Escape' && !$('hubPopup').open) menu(false);
});
window.matchMedia('(max-width: 960px)').addEventListener('change', () => {
  if (!hub.hidden) {
    $('sideHub').inert = false;
    hub.querySelector('.hubScreen').inert = false;
    menu(false);
  }
});
window.addEventListener('hashchange', render);
render();
installFeedback();
