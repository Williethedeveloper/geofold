import { contextOf, instructions, localPlan, review } from './changes.js';

const $ = (id) => document.getElementById(id);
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
 <input id="classCode" aria-label="Classroom access code" placeholder="Classroom access code" autocomplete="off" type="password" hidden>
 <div class="labTabs" id="geoModes" hidden><button id="editMode">Edit model</button><button id="questionMode">Ask a question</button></div>
 <label id="libraryOption" hidden><input id="library" type="checkbox"> Consult GeoGPT’s public library</label>
 <textarea id="ask" aria-label="Question or model change" rows="3" maxlength="800"></textarea>
 <div class="examples"></div>
 <div class="butrow"><button id="undoAI" class="secondary"><i data-icon="Undo2"></i>Undo last edit</button>
 <button id="propose" class="primary"><i data-icon="Sparkles"></i>Preview edit</button></div>
 <div id="response" role="status" hidden><p id="explain"></p><div id="editsList"></div>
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
  const drafts = { edit: '', explain: '' };
  const invalidate = () => {
    ticket++;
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
  let service;
  function describe() {
    const choice = engine.value;
    $('geoModes').hidden = choice !== 'cloud';
    $('libraryOption').hidden = !explainMode;
    $('undoAI').hidden = explainMode;
    propose.lastChild.textContent = explainMode ? 'Ask GeoGPT' : 'Preview edit';
    for (const id of ['questionMode', 'editMode']) {
      const active = explainMode === (id === 'questionMode');
      $(id).classList.toggle('chosen', active);
      $(id).setAttribute('aria-pressed', active);
    }
    renderExamples();
    $('classCode').hidden = choice !== 'cloud' || !service?.locked;
    $('engineHelp').textContent =
      choice === 'local'
        ? 'Simple rules on this device. This option does not contact GeoGPT.'
        : choice === 'native'
          ? onDevice
            ? 'Uses your browser’s built-in model. The first use may download model files.'
            : 'This browser does not offer the built-in Prompt API. Try a compatible version of Chrome or Edge.'
          : service?.available
            ? service.model +
              ' receives your prompt and fold settings. Maps and notes stay local. Check answers against your course material.'
            : 'GeoGPT is unavailable here. The host needs to configure GEOGPT_API_KEY on the server. You can still select Offline commands.';
    propose.disabled = (choice === 'native' && !onDevice) || (choice === 'cloud' && !service?.available);
  }
  engine.onchange = () => switchMode(false);
  describe();
  if (location.protocol.startsWith('http')) {
    fetch('/api/geogpt')
      .then((r) => (r.ok ? r.json() : null))
      .then((value) => {
        if (!engine.isConnected) return;
        // A static or older deployment may have no GeoGPT endpoint.
        service = value?.model && value?.available ? value : null;
        if (service && !interacted && !ask.value) engine.value = 'cloud';
        describe();
      })
      .catch(() => {});
  }
  propose.onclick = async () => {
    if (!ask.value.trim()) {
      ask.focus();
      return;
    }
    interacted = true;
    const key = ++ticket;
    const active = () => key === ticket && response.isConnected && $('dialog').open;
    propose.disabled = true;
    response.hidden = false;
    applyBtn.hidden = true;
    list.replaceChildren();
    explain.textContent = explainMode ? 'Asking GeoGPT…' : 'Preparing a proposal…';
    try {
      const prompt = ask.value.trim(),
        request = { prompt, context };
      let result;
      if (engine.value === 'local') result = localPlan(prompt);
      if (engine.value === 'native') {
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
      if (engine.value === 'cloud') {
        const headers = { 'Content-Type': 'application/json' };
        if (service?.locked) headers['x-geofold-code'] = $('classCode').value;
        const r = await fetch('/api/geogpt', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            ...request,
            mode: explainMode ? 'explain' : 'edit',
            library: explainMode && $('library').checked,
          }),
          signal: AbortSignal.timeout(50000),
        });
        result = await r.json();
        if (!r.ok) throw Error(result.error || 'Unable to reach the provider.');
      }
      if (!active()) return;
      if (explainMode) {
        explain.textContent = result.explanation;
        return;
      }
      const plan = review(result, context);
      explain.textContent = plan.explanation;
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
      if (active()) explain.textContent = e.message;
    } finally {
      if (active()) {
        propose.disabled = false;
        response.scrollIntoView({ block: 'nearest' });
      }
    }
  };
}
