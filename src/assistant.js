import { contextOf, instructions, localPlan, review } from './changes.js';

const $ = (id) => document.getElementById(id);
const prompts = [
  'Make it a syncline with a plunge of 12°',
  'Isolate layer F',
  'Show the hinge zone',
  'Hide the cover and show labels',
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
    'GeoGPT',
    `<p>Describe an edit to your model. Review the proposed controls before changing the view.</p>
 <label for="engine">Edit with</label>
 <select id="engine"><option value="local">Offline commands · no LLM</option><option value="native">On-device language model</option><option value="cloud">OpenAI · hosted</option></select>
 <p class="small" id="engineHelp"></p>
 <input id="classCode" aria-label="Classroom access code" placeholder="Classroom access code" autocomplete="off" type="password" hidden>
 <textarea id="ask" aria-label="Describe the changes" rows="3" maxlength="800" placeholder="Set the amplitude to 2 and plunge to 10°"></textarea>
 <div class="examples">${prompts.map((p) => '<button>' + p + '</button>').join('')}</div>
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
  let ticket = 0;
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
  ask.oninput = invalidate;
  document.querySelectorAll('.examples button').forEach(
    (b) =>
      (b.onclick = () => {
        ask.value = b.textContent;
        invalidate();
        ask.focus();
      }),
  );
  const onDevice = window.LanguageModel;
  let service;
  function describe() {
    const choice = engine.value;
    $('classCode').hidden = choice !== 'cloud' || !service?.locked;
    $('engineHelp').textContent =
      choice === 'local'
        ? 'Runs locally. Use a sample or name controls and values.'
        : choice === 'native'
          ? onDevice
            ? 'Uses your browser’s built-in model. The first use may download model files.'
            : 'This browser does not offer the built-in Prompt API. Try a compatible version of Chrome or Edge.'
          : service?.available
            ? 'Your request and model controls go to OpenAI through this site. Maps and notes stay local.'
            : 'This deployment needs a server-side OPENAI_API_KEY to enable hosted edits.';
    propose.disabled = (choice === 'native' && !onDevice) || (choice === 'cloud' && !service?.available);
  }
  engine.onchange = invalidate;
  describe();
  if (location.protocol.startsWith('http')) {
    fetch('/api/geogpt')
      .then((r) => (r.ok ? r.json() : null))
      .then((value) => {
        if (!engine.isConnected) return;
        service = value;

        describe();
      })
      .catch(() => {});
  }
  propose.onclick = async () => {
    if (!ask.value.trim()) {
      ask.focus();
      return;
    }
    const key = ++ticket;
    const active = () => key === ticket && response.isConnected && $('dialog').open;
    propose.disabled = true;
    response.hidden = false;
    applyBtn.hidden = true;
    list.replaceChildren();
    explain.textContent = 'Preparing a proposal…';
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
          body: JSON.stringify(request),
          signal: AbortSignal.timeout(28000),
        });
        result = await r.json();
        if (!r.ok) throw Error(result.error || 'Unable to reach the provider.');
      }
      if (!active()) return;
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
