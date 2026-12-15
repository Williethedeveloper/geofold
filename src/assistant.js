import { contextOf, instructions, localPlan, review } from './changes.js';

const $ = (id) => document.getElementById(id);
// In-memory only. Never include a personal key in a model link, browser storage,
// application logs or a prompt. Forget it on navigation, including page caching.
let tabKey = '';
if (typeof window !== 'undefined')
  window.addEventListener('pagehide', () => {
    tabKey = '';
    const field = $('personalKey');
    if (field) {
      field.value = '';
      field.oninput?.();
    }
  });

export function assistantAction(choice, question, service, hasKey, hasNative) {
  if (choice === 'local') return 'local';
  if (choice === 'native') return hasNative ? 'native' : 'offline';
  if (service?.available || (service?.personalKey && hasKey)) return 'cloud';
  if (question) return service?.personalKey ? 'key' : 'unavailable';
  return 'offline';
}
const prompts = [
  'Make it a syncline with a plunge of 12°',
  'Isolate layer F',
  'Show the hinge zone',
  'Hide the cover and show labels',
];
const questions = [
  'Why do the beds dip in opposite directions?',
  'How would erosion change the outcrop pattern?',
  'How can I tell a syncline from an anticline?',
];
const parse = (text) =>
  JSON.parse(
    text
      .replace(/^```(?:json)?/i, '')
      .replace(/```$/, '')
      .trim(),
  );
export function geoGPT({ state, getView, modal, close, apply, undo, canUndo }) {
  const context = contextOf(state, getView());
  modal(
    'GeoGPT & model tools',
    `<label for="engine">Assistant</label>
 <select id="engine"><option value="cloud">GeoGPT · Zhejiang Lab</option><option value="local" selected>Offline commands · no LLM</option><option value="native">On-device language model</option></select>
 <p class="small" id="engineHelp"></p>
 <div id="keySettings" hidden>
 <button type="button" id="keyToggle" aria-expanded="false" aria-controls="keyEntry">Use my GeoGPT key</button>
 <div id="keyEntry" hidden>
 <label for="personalKey">GeoGPT API key</label>
 <input id="personalKey" type="password" spellcheck="false" autocapitalize="none" autocomplete="off" maxlength="2048" placeholder="Enter your key here">
 <p><a href="https://geogpt-sg.zero2x.org/developer/api-keys" rel="noopener noreferrer" target="_blank">Get a key from Zhejiang Lab</a>. GeoFold passes it through this private site to GeoGPT and keeps it only in this tab until you refresh or forget it.</p>
 </div>
 </div>
 <input id="classCode" aria-label="Classroom access code" placeholder="Classroom access code" autocomplete="off" type="password" hidden>
 <div class="labTabs" id="geoModes" hidden><button id="editMode">Edit model</button><button id="questionMode">Ask a question</button></div>
 <label id="libraryOption" hidden><input id="library" type="checkbox"> Consult GeoGPT’s public library</label>
 <textarea id="ask" aria-label="Question or model change" rows="3" maxlength="800"></textarea>
 <div class="examples"></div>
 <div class="butrow"><button id="undoAI" class="secondary"><i data-icon="Undo2"></i>Undo last edit</button>
 <button id="propose" class="primary"><i data-icon="Sparkles"></i><span id="submitText">Preview edit</span></button></div>
 <div id="response" role="status" hidden><p id="explain"></p><button type="button" class="secondary full" id="retryOffline" hidden>Preview offline</button><div id="editsList"></div>
 <button class="primary full" id="applyPlan" hidden>Apply changes</button></div>`,
  );
  const engine = $('engine'),
    ask = $('ask'),
    propose = $('propose'),
    response = $('response'),
    explain = $('explain'),
    applyBtn = $('applyPlan'),
    list = $('editsList');
  let ticket = 0,
    explainMode = false,
    interacted = false;
  let service,
    busy = false;
  const drafts = { edit: '', explain: '' };
  const invalidate = () => {
    ticket++;
    busy = false;
    response.hidden = true;
    applyBtn.hidden = true;
    describe();
  };
  $('undoAI').disabled = !canUndo;
  $('undoAI').onclick = () => {
    close();
    undo();
  };
  ask.oninput = () => {
    interacted = true;
    invalidate();
  };
  $('library').onchange = invalidate;
  const keyField = $('personalKey'),
    keyBox = $('keyEntry'),
    toggle = $('keyToggle');
  function openEntry(open) {
    keyBox.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) keyField.focus();
    else keyField.value = '';
  }
  toggle.onclick = () => {
    if (tabKey) {
      tabKey = '';
      openEntry(false);
    } else openEntry(keyBox.hidden);
    invalidate();
  };
  keyField.oninput = invalidate;
  $('classCode').oninput = invalidate;
  $('dialog').addEventListener(
    'close',
    () => {
      keyField.value = '';
    },
    { once: true },
  );
  function switchMode(question) {
    interacted = true;
    drafts[explainMode ? 'explain' : 'edit'] = ask.value;
    explainMode = question;
    ask.value = drafts[question ? 'explain' : 'edit'];
    invalidate();
  }
  $('editMode').onclick = () => switchMode(false);
  $('questionMode').onclick = () => switchMode(true);
  let previousMode;
  function renderExamples() {
    if (previousMode === explainMode) return;
    previousMode = explainMode;
    const examples = explainMode ? questions : prompts;
    ask.placeholder = explainMode ? questions[0] : 'Set the amplitude to 2 and plunge to 10°';
    document.querySelector('#content .examples').replaceChildren(
      ...examples.map((text) => {
        const b = document.createElement('button');
        b.textContent = text;
        b.onclick = () => {
          ask.value = text;
          ask.oninput();
          ask.focus();
        };
        return b;
      }),
    );
  }
  const onDevice = window.LanguageModel;
  function getAction() {
    return assistantAction(
      engine.value,
      explainMode,
      service,
      Boolean(tabKey || keyField.value.trim()),
      Boolean(onDevice),
    );
  }
  function describe() {
    const choice = engine.value;
    $('geoModes').hidden = choice !== 'cloud';
    $('libraryOption').hidden = !explainMode;
    $('undoAI').hidden = explainMode;
    const action = getAction();
    $('submitText').textContent =
      action === 'offline'
        ? 'Preview offline'
        : action === 'key'
          ? 'Enter GeoGPT key'
          : action === 'unavailable'
            ? 'Check connection'
            : explainMode
              ? 'Ask GeoGPT'
              : 'Preview edit';
    $('keySettings').hidden = choice !== 'cloud' || !service?.personalKey;
    toggle.textContent = tabKey ? 'Forget key' : keyBox.hidden ? 'Use my GeoGPT key' : 'Close key entry';
    if (choice !== 'cloud') openEntry(false);
    for (const id of ['questionMode', 'editMode']) {
      const active = explainMode === (id === 'questionMode');
      $(id).classList.toggle('chosen', active);
      $(id).setAttribute('aria-pressed', active);
    }
    renderExamples();
    $('classCode').hidden = choice !== 'cloud' || !service?.locked;
    const help = $('engineHelp');
    if (choice === 'local')
      help.textContent = 'Use a sample or type an edit. Commands run here without contacting GeoGPT.';
    else if (choice === 'native')
      help.textContent = onDevice
        ? 'Uses your browser’s built-in model. First use may require a download.'
        : 'Your browser has no built-in model. Preview this edit with offline commands.';
    else if (action === 'cloud')
      help.textContent =
        service.model + ' receives your prompt and model controls. Maps and notes stay local.';
    else if (service?.personalKey)
      help.textContent = explainMode
        ? 'Enter a GeoGPT key to ask a geology question.'
        : 'Preview supported edits offline, or add a key to use GeoGPT.';
    else
      help.textContent = explainMode
        ? 'Questions require a connected GeoGPT server.'
        : 'GeoGPT is not connected. You can preview supported edits on this device.';
    propose.disabled = busy;
  }
  engine.onchange = () => switchMode(false);
  describe();
  async function check() {
    if (!location.protocol.startsWith('http')) return;
    try {
      const r = await fetch('/api/geogpt', { cache: 'no-store', signal: AbortSignal.timeout(7000) });
      if (!r.ok) return;
      const value = await r.json();
      if (!engine.isConnected || !$('dialog').open) return;
      service = value?.model && (value.available || value.personalKey) ? value : null;
      if (service && !interacted && !ask.value) engine.value = 'cloud';
      describe();
    } catch {
      /* A static deployment can still preview edits locally. */
    }
  }
  check();
  $('retryOffline').onclick = () => submit(true);
  propose.onclick = () => submit(false);
  async function submit(forceOffline) {
    const action = forceOffline ? 'offline' : getAction();
    if (action === 'key') {
      openEntry(true);
      return;
    }
    if (action === 'unavailable') {
      await check();
      if (getAction() === 'unavailable' && response.isConnected) {
        response.hidden = false;
        explain.textContent =
          'This site has no GeoGPT connection. Choose Edit model to use offline commands.';
        $('retryOffline').hidden = true;
        list.replaceChildren();
        applyBtn.hidden = true;
      }
      return;
    }
    if (!ask.value.trim()) {
      ask.focus();
      return;
    }
    interacted = true;
    const key = ++ticket;
    const active = () => key === ticket && response.isConnected && $('dialog').open;
    busy = true;
    propose.disabled = true;
    $('retryOffline').hidden = true;
    response.hidden = false;
    applyBtn.hidden = true;
    list.replaceChildren();
    explain.textContent = explainMode ? 'Asking GeoGPT…' : 'Preparing a proposal…';
    try {
      const prompt = ask.value.trim(),
        request = { prompt, context };
      let result;
      if (action === 'local' || action === 'offline') result = localPlan(prompt);
      if (action === 'native') {
        if (!onDevice || (await onDevice.availability()) === 'unavailable')
          throw Error('This device cannot run the browser model. Try offline commands.');
        const session = await onDevice.create({
          initialPrompts: [{ role: 'system', content: instructions }],
        });
        try {
          result = parse(await session.prompt(JSON.stringify(request)));
        } finally {
          session.destroy();
        }
      }
      if (action === 'cloud') {
        const personalKey = service.personalKey ? tabKey || keyField.value.trim() : undefined;
        const headers = { 'Content-Type': 'application/json' };
        if (service?.locked) headers['x-geofold-code'] = $('classCode').value;
        const r = await fetch('/api/geogpt', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            ...request,
            personalKey,
            mode: explainMode ? 'explain' : 'edit',
            library: explainMode && $('library').checked,
          }),
          redirect: 'error',
          cache: 'no-store',
          signal: AbortSignal.timeout(50000),
        });
        if (!r.headers.get('content-type')?.includes('application/json'))
          throw Error('GeoGPT is unreachable. Refresh the page and check that you are signed in.');
        result = await r.json();
        if (!r.ok) throw Error(result.error || 'Unable to reach the provider.');
        if (active() && personalKey) {
          tabKey = personalKey;
          openEntry(false);
        }
      }
      if (!active()) return;
      if (explainMode) {
        explain.textContent = result.explanation;
        return;
      }
      const plan = review(result, context);
      explain.textContent = (action === 'offline' ? 'Offline preview. ' : '') + plan.explanation;
      if (plan.rows.length) {
        const labels = document.createElement('div');
        labels.innerHTML = '<b>Control</b><b>Current</b><b>Proposed</b>';
        list.append(labels);
      }
      for (const row of plan.rows) {
        const line = document.createElement('div');
        for (const v of row) {
          const span = document.createElement('span');
          span.textContent = v;
          line.append(span);
        }
        list.append(line);
      }
      applyBtn.hidden = !plan.rows.length;
      applyBtn.onclick = () => {
        if (active()) {
          close();
          apply(plan.changes);
        }
      };
    } catch (e) {
      if (active()) {
        explain.textContent = e.message;
        $('retryOffline').hidden = explainMode || !['cloud', 'native'].includes(action);
      }
    } finally {
      if (active()) {
        busy = false;
        describe();
        response.scrollIntoView({ block: 'nearest' });
      }
    }
  }
}
