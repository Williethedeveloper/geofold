import { checkFeedback } from '../src/feedback-data.js';

// Only the anonymous submit path can be called from the public app.
// No read credential or review route belongs in this deployment.
const submitURL = 'https://geofold-feedback.delicateanvil8.chatgpt.site/submit';

export async function recordFeedback(data, send = fetch) {
  const { data: body, error, field } = checkFeedback(data);
  if (error) return { status: 400, result: { error, field } };
  try {
    const response = await send(submitURL, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });
    if (response.status === 429)
      return { status: 429, result: { error: 'Please wait a minute, then try again.' } };
    if (response.ok && (await response.json()).saved === true)
      return { status: 200, result: { saved: true } };
  } catch {
    /* Keep the form open and allow a safe retry. */
  }
  return { status: 503, result: { error: 'We couldn’t confirm your rating. Please try again.' } };
}

export default async function submit(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required.' });
  if (req.headers['sec-fetch-site'] === 'cross-site')
    return res.status(403).json({ error: 'Open GeoFold to rate it.' });
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json')
    return res.status(415).json({ error: 'JSON required.' });
  if (Number(req.headers['content-length']) > 4096)
    return res.status(413).json({ error: 'Please shorten your answers.' });
  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'Invalid submission.' });
    }
  }
  const { status, result } = await recordFeedback(body);
  return res.status(status).json(result);
}
