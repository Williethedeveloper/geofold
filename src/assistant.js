import { contextOf, instructions, localPlan, review } from './changes.js';
import { geoModels, gptModel, isGeo, modelName, parseEdit, sharedPrompt, providerRequest } from './models.js';

const $ = (id) => document.getElementById(id);
// In-memory only. Never include a personal key in a model link, browser storage,
// application logs or a prompt. Forget it on navigation, including page caching.
let tabKey = '';
let preference = '';
const selectable = (id) => isGeo(id) || ['local', 'native', 'chatgpt', 'openai'].includes(id);
try {
  const saved = sessionStorage.getItem('geofold.model');
  if (selectable(saved)) preference = saved;
} catch {
  /* Session storage is optional for local files. */
}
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
  if (choice === 'chatgpt') return 'chatgpt';
  if (choice === 'openai') return service?.openai === gptModel ? 'openai' : 'setup';
  if (choice === 'local') return 'local';
  if (choice === 'native') return hasNative ? 'native' : 'offline';
  if (!isGeo(choice)) return 'unavailable';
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
export function geoGPT({ state, getView, modal, close, apply, undo, canUndo }) {
  const context = contextOf(state, getView());
  modal(
    'Lab assistant',
    `<label for="engine">Choose a model</label>
 <select id="engine">
 <optgroup label="Your account"><option value="chatgpt">ChatGPT · My account</option></optgroup>
 <optgroup label="GeoGPT · Zhejiang Lab">${Object.entries(geoModels)
   .map(([choice, model]) => '<option value="' + choice + '">GeoGPT · ' + model.label + '</option>')
   .join('')}</optgroup>
 <optgroup label="Classroom API"><option value="openai" id="gptChoice">GPT-5.4 mini · Setup required</option></optgroup>
 <optgroup label="On this device"><option value="native">On-device language model</option><option value="local" selected>Offline commands · no LLM</option></optgroup>
 </select>
 <p class="small" id="engineHelp"></p>
 <button type="button" id="useAccount" class="secondary full" hidden>Use my ChatGPT account</button>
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
 <section id="handoff" hidden>
 <details id="outgoing"><summary>Review what you’ll copy<i data-icon="ChevronDown"></i></summary>
 <textarea id="copyText" readonly aria-label="Prompt and fold controls to copy" rows="5"></textarea></details>
 <div class="butrow">
 <button id="copyPrompt" type="button" class="primary">1. Copy prompt</button>
 <a id="openChat" class="secondary" target="_blank" rel="noopener noreferrer" href="https://chatgpt.com/">2. Open ChatGPT</a>
 </div>
 <p id="copyStatus" role="status"></p>
 <div id="returnEdit"><label for="returnedEdit">3. Paste the JSON reply from ChatGPT</label>
 <textarea id="returnedEdit" maxlength="12000" rows="3" spellcheck="false" autocomplete="off" placeholder="Paste your edit here, then preview it below."></textarea></div>
 </section>
 <div class="butrow"><button id="undoAI" class="secondary"><i data-icon="Undo2"></i>Undo last edit</button>
 <button id="propose" class="primary"><i data-icon="Sparkles"></i><span id="submitText">Preview edit</span></button></div>
 <div id="response" role="status" hidden><strong id="answeredBy"></strong><p id="explain"></p><button type="button" class="secondary full" id="retryOffline" hidden>Preview offline</button><div id="editsList"></div>
 <button class="primary full" id="applyPlan" hidden>Apply changes</button></div>`,
  );
  const engine = $('engine'),
    ask = $('ask'),
    propose = $('propose'),
    response = $('response'),
    explain = $('explain'),
    applyBtn = $('applyPlan'),
    list = $('editsList');
  if (preference) engine.value = preference;
  const returned = $('returnedEdit');
  let pending = null;
  let ticket = 0,
    explainMode = false,
    interacted = false;
  let service,
    busy = false;
  const drafts = { edit: '', explain: '' };
  const invalidate = () => {
    ticket++;
    pending?.abort();
    pending = null;
    busy = false;
    response.hidden = true;
    applyBtn.hidden = true;
    applyBtn.onclick = null;
    describe();
  };
  $('undoAI').disabled = !canUndo;
  $('undoAI').onclick = () => {
    close();
    undo();
  };
  ask.oninput = () => {
    interacted = true;
    returned.value = '';
    $('copyStatus').textContent = '';
    invalidate();
  };
  returned.oninput = invalidate;
  $('copyPrompt').onclick = async () => {
    if (!ask.value.trim()) {
      ask.focus();
      return;
    }
    const payload = $('copyText'),
      status = $('copyStatus'),
      generation = ticket;
    const done = explainMode
      ? 'Paste the prompt into ChatGPT to ask your question.'
      : 'Paste the prompt into ChatGPT, then bring its JSON reply back here.';
    try {
      await navigator.clipboard.writeText(payload.value);
      if (generation === ticket) status.textContent = 'Copied. ' + done;
    } catch {
      if (generation !== ticket) return;
      $('outgoing').open = true;
      payload.focus();
      payload.select();
      status.textContent = 'Copy the selected text manually. ' + done;
    }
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
      ticket++;
      pending?.abort();
    },
    { once: true },
  );
  function switchMode(question) {
    interacted = true;
    drafts[explainMode ? 'explain' : 'edit'] = ask.value;
    explainMode = question;
    $('copyStatus').textContent = '';
    ask.value = drafts[question ? 'explain' : 'edit'];
    invalidate();
  }
  let preferredQuestion = false;
  $('editMode').onclick = () => {
    preferredQuestion = false;
    switchMode(false);
  };
  $('questionMode').onclick = () => {
    preferredQuestion = true;
    switchMode(true);
  };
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
    const geo = isGeo(choice),
      chat = choice === 'chatgpt';
    $('geoModes').hidden = !geo && !chat && choice !== 'openai';
    $('libraryOption').hidden = !explainMode || !geo;
    $('handoff').hidden = !chat;
    $('returnEdit').hidden = explainMode;
    if (chat)
      $('copyText').value = ask.value.trim()
        ? sharedPrompt(ask.value, context, explainMode)
        : 'Enter a prompt above to see what will be copied.';
    $('gptChoice').textContent =
      service?.openai === gptModel ? 'OpenAI · GPT-5.4 mini' : 'GPT-5.4 mini · Setup required';
    $('undoAI').hidden = explainMode;
    const action = getAction();
    $('useAccount').hidden = action !== 'setup';
    propose.hidden = (chat && explainMode) || action === 'setup';
    $('submitText').textContent =
      {
        offline: 'Preview offline',
        key: 'Enter GeoGPT key',
        unavailable: 'Check connection',
        chatgpt: 'Preview reply',
      }[action] || (explainMode ? (action === 'openai' ? 'Ask GPT' : 'Ask GeoGPT') : 'Preview edit');
    $('keySettings').hidden = !geo || !service?.personalKey;
    toggle.textContent = tabKey ? 'Forget key' : keyBox.hidden ? 'Use my GeoGPT key' : 'Close key entry';
    if (!geo) openEntry(false);
    for (const id of ['questionMode', 'editMode']) {
      const active = explainMode === (id === 'questionMode');
      $(id).classList.toggle('chosen', active);
      $(id).setAttribute('aria-pressed', active);
    }
    renderExamples();
    $('classCode').hidden = !service?.locked || !(geo || action === 'openai');
    const help = $('engineHelp');
    if (chat)
      help.textContent =
        'Use your ChatGPT account, including Plus. Copy your prompt and fold settings, then paste them into ChatGPT. Nothing is sent automatically.';
    else if (action === 'setup')
      help.textContent =
        'In-app GPT needs an OpenAI API key set by the host. ChatGPT Plus covers use in ChatGPT. You can use your account below.';
    else if (action === 'openai')
      help.textContent =
        'This sends your prompt and fold settings to OpenAI using the classroom API account. Maps and notes stay local.';
    else if (choice === 'local')
      help.textContent = 'Use a sample or type an edit. Commands run here without contacting GeoGPT.';
    else if (choice === 'native')
      help.textContent = onDevice
        ? 'Uses your browser’s built-in model. First use may require a download.'
        : 'Your browser has no built-in model. Preview this edit with offline commands.';
    else if (action === 'cloud')
      help.textContent =
        modelName(choice) + ' receives your prompt and model controls. Maps and notes stay local.';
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
  engine.onchange = () => {
    preference = engine.value;
    try {
      sessionStorage.setItem('geofold.model', preference);
    } catch {}
    $('classCode').value = '';
    $('copyStatus').textContent = '';
    switchMode(preferredQuestion && (isGeo(preference) || ['openai', 'chatgpt'].includes(preference)));
  };
  $('useAccount').onclick = () => {
    engine.value = 'chatgpt';
    engine.onchange();
  };
  describe();
  async function check() {
    if (!location.protocol.startsWith('http')) return;
    try {
      const r = await fetch('/api/geogpt', { cache: 'no-store', signal: AbortSignal.timeout(7000) });
      if (!r.ok) return;
      const value = await r.json();
      if (!engine.isConnected || !$('dialog').open) return;
      service = value;
      if (!preference && !interacted && !ask.value) {
        const selected = Object.keys(geoModels).find((id) => geoModels[id].id === value?.model);
        if (selected && (value.available || value.personalKey)) engine.value = selected;
        else if (value?.openai === gptModel) engine.value = 'openai';
      }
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
    const choice = engine.value,
      question = explainMode;
    if (busy || action === 'setup' || (action === 'chatgpt' && question)) return;
    if (action === 'chatgpt' && !returned.value.trim()) {
      $('copyStatus').textContent = 'Paste the JSON reply from ChatGPT before previewing.';
      returned.focus();
      return;
    }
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
    if (!ask.value.trim() && action !== 'chatgpt') {
      ask.focus();
      return;
    }
    interacted = true;
    const key = ++ticket;
    const controller = new AbortController();
    pending = controller;
    const active = () => key === ticket && response.isConnected && $('dialog').open;
    busy = true;
    propose.disabled = true;
    $('retryOffline').hidden = true;
    response.hidden = false;
    applyBtn.hidden = true;
    list.replaceChildren();
    $('answeredBy').textContent =
      action === 'offline'
        ? 'Offline commands'
        : action === 'chatgpt'
          ? 'Imported ChatGPT reply'
          : modelName(choice);
    explain.textContent = question ? 'Preparing an answer…' : 'Preparing a proposal…';
    try {
      const prompt = ask.value.trim(),
        request = { prompt, context };
      let result;
      if (action === 'chatgpt') result = parseEdit(returned.value);
      if (action === 'local' || action === 'offline') result = localPlan(prompt);
      if (action === 'native') {
        if (!onDevice || (await onDevice.availability()) === 'unavailable')
          throw Error('This device cannot run the browser model. Try offline commands.');
        if (!active()) return;
        const session = await onDevice.create({
          initialPrompts: [{ role: 'system', content: instructions }],
        });
        try {
          if (!active()) return;
          result = parseEdit(await session.prompt(JSON.stringify(request)));
        } finally {
          session.destroy();
        }
      }
      if (action === 'cloud' || action === 'openai') {
        const personalKey =
          action === 'cloud' && service.personalKey ? tabKey || keyField.value.trim() : undefined;
        const headers = { 'Content-Type': 'application/json' };
        if (service?.locked) headers['x-geofold-code'] = $('classCode').value;
        const r = await fetch('/api/geogpt', {
          method: 'POST',
          headers,
          body: JSON.stringify(
            providerRequest(choice, prompt, context, question, $('library').checked, personalKey),
          ),
          redirect: 'error',
          cache: 'no-store',
          signal:
            typeof AbortSignal.any === 'function'
              ? AbortSignal.any([controller.signal, AbortSignal.timeout(50000)])
              : AbortSignal.timeout(50000),
        });
        if (!r.headers.get('content-type')?.includes('application/json'))
          throw Error('The model service is unreachable. Refresh the page and check that you are signed in.');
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
        $('retryOffline').hidden = explainMode || !['cloud', 'openai', 'native'].includes(action);
      }
    } finally {
      if (active()) {
        pending = null;
        busy = false;
        describe();
        response.scrollIntoView({ block: 'nearest' });
      }
    }
  }
}
