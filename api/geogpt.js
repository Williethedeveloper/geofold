import { instructions, fields, validatePlan } from '../src/changes.js';
import { classroom, tutor, geoModels, gptModel, parseEdit } from '../src/models.js';

// GeoChat supports explicitly named geoscience models. GeoGPT's separate v1/chat/completions
// endpoint does not currently support model selection. See https://geogpt.zero2x.org/developer-docs
const base = 'https://geogpt-sg.zero2x.org/be-api/service/api/geoChat/';
const modules = new Set(Object.values(geoModels).map((m) => m.id));

export function parseRequest(body) {
  const data = typeof body === 'string' ? JSON.parse(body) : body;
  if (!data || typeof data.prompt !== 'string' || !data.prompt.trim() || data.prompt.length > 800)
    throw Error('Invalid prompt');
  const mode = data.mode ?? 'edit';
  if (!['edit', 'explain'].includes(mode)) throw Error('Invalid mode');
  const context = {};
  for (const [k, v] of Object.entries(data.context || {})) {
    if (!Object.hasOwn(fields, k) || !['number', 'string'].includes(typeof v) || String(v).length > 30)
      throw Error('Invalid context');
    context[k] = v;
  }
  return { context, prompt: data.prompt, mode, library: mode === 'explain' && data.library === true };
}

// GeoChat's final SSE event contains a URL-encoded list of Markdown blocks.
// Decode the container and the individual strings separately. Ignore metadata and reasoning.
export function readAnswer(raw) {
  const events = raw
    .replaceAll('\r\n', '\n')
    .split(/\n\n+/)
    .map((part) => {
      const lines = part.split('\n').filter((line) => line.startsWith('data:'));
      let value = (lines.length ? lines.map((line) => line.slice(5).trimStart()).join('\n') : part).trim();
      for (let n = 0; n < 2 && value.startsWith('"'); n++) {
        try {
          value = JSON.parse(value);
        } catch {
          break;
        }
      }
      return value;
    })
    .join('');
  const end = events.lastIndexOf('<end></end>');
  if (end < 0) throw Error('Incomplete GeoGPT stream');
  const blocks = Array.from(events.slice(0, end).matchAll(/<markdown>([\s\S]*?)<\/markdown>/g));
  // GeoChat can send earlier snapshots. Use the final answer only.
  const encoded = blocks.at(-1)?.[1];
  if (!encoded) throw Error('Missing answer');
  const list = JSON.parse(decodeURIComponent(encoded));
  const result = list
    .filter((item) => item?.type?.toLowerCase() === 'markdown' && typeof item.content === 'string')
    .map((item) => {
      try {
        return decodeURIComponent(item.content);
      } catch {
        return item.content;
      }
    })
    .join('')
    .trim();
  if (!result) throw Error('Empty answer');
  return result;
}
function editFromAnswer(text) {
  const parsed = parseEdit(text);
  const plan = validatePlan(parsed);
  return {
    explanation: plan.explanation,
    changes: Object.entries(plan.changes).map(([key, value]) => ({ key, value: String(value) })),
  };
}

// Use Structured Outputs for edits. Even a schema-valid reply must pass GeoFold's
// numeric limits and field checks before the student can review it.
const editFormat = {
  type: 'json_schema',
  name: 'fold_edit',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['explanation', 'changes'],
    properties: {
      explanation: { type: 'string' },
      changes: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['key', 'value'],
          properties: { key: { type: 'string', enum: Object.keys(fields) }, value: { type: 'string' } },
        },
      },
    },
  },
};
async function askOpenAI({ prompt, context, mode }, key, signal) {
  const edit = mode === 'edit';
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    redirect: 'error',
    cache: 'no-store',
    signal,
    body: JSON.stringify({
      model: gptModel,
      store: false,
      max_output_tokens: 1200,
      reasoning: { effort: 'none' },
      instructions: (edit ? instructions : tutor) + '\n' + classroom,
      input: JSON.stringify({ prompt, context }),
      ...(edit ? { text: { format: editFormat } } : {}),
    }),
  });
  if (!response.ok) throw Object.assign(Error('OpenAI request failed'), { status: response.status });
  const result = await response.json();
  if (result.status !== 'completed') throw Error('Response incomplete');
  const message = result.output.find((item) => item.type === 'message' && item.role === 'assistant');
  const text = message?.content?.find((item) => item.type === 'output_text')?.text?.trim();
  if (!text) throw Error('No answer');
  return edit ? editFromAnswer(text) : { explanation: text.slice(0, 3000), changes: [] };
}

export default function handler(req, res) {
  return runGeoGPT(req, res, process.env);
}

// Only the owner-private Site adapter enables a per-request key. Public deployments
// continue to use server environment variables and the optional classroom code.
export async function runGeoGPT(req, res, env, allowPersonalKey = false) {
  const ownerKey = env.GEOGPT_API_KEY?.trim();
  const code = env.GEOGPT_ACCESS_CODE;
  const defaultModel = env.GEOGPT_MODEL?.trim() || geoModels.cloud.id;
  // Public classrooms must set an access code before using a billable shared OpenAI key.
  const openaiKey = allowPersonalKey || code ? env.OPENAI_API_KEY?.trim() : undefined;
  const supported = modules.has(defaultModel);
  const ready = Boolean(ownerKey) && supported;
  const personalKey = allowPersonalKey && !ownerKey && supported;
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET')
    return res.status(200).json({
      available: ready,
      locked: Boolean(code),
      model: ready || personalKey ? defaultModel : null,
      ...(openaiKey ? { openai: gptModel } : {}),
      ...(personalKey ? { personalKey: true } : {}),
    });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  if (!ready && !personalKey && !openaiKey)
    return res.status(503).json({ error: 'No hosted model is configured.' });
  if (code && req.headers['x-geofold-code'] !== code)
    return res.status(403).json({ error: 'Check the classroom access code.' });
  if (!req.headers['content-type']?.startsWith('application/json'))
    return res.status(415).json({ error: 'Use JSON.' });
  let data,
    model,
    provider,
    key = ownerKey;
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    provider = body?.provider ?? 'geogpt';
    if (!['openai', 'geogpt'].includes(provider)) throw Error('Unsupported provider');
    const openai = provider === 'openai';
    model = body?.model ?? (openai ? gptModel : defaultModel);
    if (openai ? model !== gptModel : !modules.has(model))
      return res.status(400).json({ error: 'Choose a supported model.' });
    if (openai && (body.personalKey !== undefined || body.library))
      return res.status(400).json({ error: 'GeoGPT options are only valid for GeoGPT.' });
    if (openai ? !openaiKey : !ready && !personalKey)
      return res.status(503).json({ error: 'This model is not configured on this site.' });
    if (!openai && personalKey) {
      if (typeof body?.personalKey !== 'string' || !/^\S{1,2048}$/.test(body.personalKey.trim()))
        return res.status(400).json({ error: 'Enter your GeoGPT API key to use Zhejiang Lab.' });
      key = body.personalKey.trim();
    }
    data = parseRequest(body);
  } catch {
    return res.status(400).json({ error: 'Invalid request. Use up to 800 characters.' });
  }
  const name = provider === 'openai' ? 'OpenAI' : 'GeoGPT';
  const signal = AbortSignal.timeout(45000);
  async function call(path, body) {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + key,
        ...(body ? { 'Content-Type': 'application/json', Accept: 'text/event-stream' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
    if (!response.ok) throw Object.assign(Error('GeoGPT request failed'), { status: response.status });
    return response;
  }
  try {
    if (provider === 'openai') return res.status(200).json(await askOpenAI(data, openaiKey, signal));
    // A fresh session per request keeps student conversations separate on shared deployments.
    const session = await (await call('generate')).json();
    if (['401', '403', '429'].includes(String(session.code)))
      throw Object.assign(Error('Session unavailable'), { status: Number(session.code) });
    if (session.code !== '00000' || typeof session.data !== 'string' || !session.data.trim())
      throw Error('Session unavailable');
    const { context, prompt, mode, library } = data;
    const task = mode === 'explain' ? tutor : instructions;
    const response = await call('sendMsg', {
      sessionId: session.data,
      module: model,
      isRAG: false,
      isRAGCommon: library,
      text: [task, classroom, JSON.stringify({ context, prompt })].join('\n'),
    });
    const answer = readAnswer(await response.text());
    if (mode === 'explain') return res.status(200).json({ explanation: answer.slice(0, 3000), changes: [] });
    return res.status(200).json(editFromAnswer(answer));
  } catch (err) {
    if (err.status === 401 || err.status === 403)
      return res
        .status(502)
        .json({ error: name + ' denied access. Check the API key and your access to this model.' });
    if (err.status === 429)
      return res
        .status(429)
        .json({ error: name + ' has reached a usage limit. Wait a moment or check your quota.' });
    if (signal.aborted)
      return res.status(504).json({ error: name + ' timed out. Please try a shorter question.' });
    return res.status(502).json({
      error: name + ' did not return a usable response. Retry or choose another model.',
    });
  }
}
