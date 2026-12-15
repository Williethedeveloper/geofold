import { instructions, fields, validatePlan } from '../src/changes.js';

// Enable by setting OPENAI_API_KEY on the server. A lecturer can set a separate
// GEOGPT_ACCESS_CODE to restrict requests on a public deployment.
export function parseRequest(body) {
  const data = typeof body === 'string' ? JSON.parse(body) : body;
  if (!data || typeof data.prompt !== 'string' || !data.prompt.trim() || data.prompt.length > 800)
    throw Error('Invalid prompt');
  const context = {};
  for (const [k, v] of Object.entries(data.context || {})) {
    if (!Object.hasOwn(fields, k) || !['number', 'string'].includes(typeof v) || String(v).length > 30)
      throw Error('Invalid context');
    context[k] = v;
  }
  return { context, prompt: data.prompt };
}
const schema = {
  type: 'object',
  properties: {
    explanation: { type: 'string' },
    changes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { key: { type: 'string', enum: Object.keys(fields) }, value: { type: 'string' } },
        required: ['key', 'value'],
        additionalProperties: false,
      },
    },
  },
  required: ['explanation', 'changes'],
  additionalProperties: false,
};

export default async function handler(req, res) {
  const key = process.env.OPENAI_API_KEY,
    code = process.env.GEOGPT_ACCESS_CODE;
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ available: Boolean(key), locked: Boolean(code) });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  if (!key) return res.status(503).json({ error: 'The host has not enabled the OpenAI connection.' });
  if (code && req.headers['x-geofold-code'] !== code)
    return res.status(403).json({ error: 'Check the classroom access code.' });
  if (!req.headers['content-type']?.startsWith('application/json'))
    return res.status(415).json({ error: 'Use JSON.' });
  let data;
  try {
    data = parseRequest(req.body);
  } catch {
    return res.status(400).json({ error: 'Invalid request. Use up to 800 characters.' });
  }
  try {
    const upstream = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.GEOGPT_MODEL || 'gpt-4.1-mini',
        store: false,
        instructions,
        input: JSON.stringify(data),
        max_output_tokens: 600,
        text: { format: { type: 'json_schema', name: 'geofold_changes', strict: true, schema } },
      }),
      signal: AbortSignal.timeout(22000),
    });
    if (!upstream.ok) throw Error('Provider error');
    const reply = await upstream.json();
    const text = reply.output.flatMap((m) => m.content || []).find((c) => c.type === 'output_text')?.text;
    const plan = JSON.parse(text);
    validatePlan(plan);
    return res.status(200).json(plan);
  } catch {
    return res
      .status(502)
      .json({ error: 'No valid edit was returned. Try again or use the offline commands.' });
  }
}
