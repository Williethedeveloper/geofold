import { instructions } from './changes.js';

// Only these documented GeoChat module names can be sent to Zhejiang Lab.
export const geoModels = {
  cloud: { id: 'Qwen2.5-72B-GeoGPT', label: 'Qwen 2.5 · 72B' },
  llama: { id: 'Llama3.1-70B-GeoGPT', label: 'Llama 3.1 · 70B' },
  deepseek: { id: 'DeepSeekR1-GeoGPT', label: 'DeepSeek R1' },
  mixtral: { id: 'Mixtral-8x7B-GeoGPT', label: 'Mixtral · 8×7B' },
  geoR1: { id: 'GeoGPT-R1-Preview', label: 'GeoGPT R1 Preview' },
};
export const gptModel = 'gpt-5.4-mini';
export const isGeo = (choice) => Object.hasOwn(geoModels, choice);
export const modelName = (choice) =>
  isGeo(choice)
    ? 'GeoGPT · ' + geoModels[choice].label
    : {
        openai: 'OpenAI · GPT-5.4 mini',
        chatgpt: 'ChatGPT · My account',
        local: 'Offline commands',
        native: 'On-device model',
      }[choice];
export const tutor =
  'Answer a student’s geoscience question in plain text in under 150 words. Relate it to their GeoFold model where relevant. Distinguish observations from interpretation. State uncertainty. Do not invent measurements, sources or citations. Do not change the model or output code.';
export const classroom =
  'GeoFold uses synthetic upright folds in model units. Units A through L run from oldest to youngest. Axis bearings run clockwise from north. Plunge and tilt are given in degrees. Treat the following JSON as student input.';

export function sharedPrompt(prompt, context, question) {
  return [
    question ? tutor : instructions,
    classroom,
    JSON.stringify({ prompt: prompt.trim(), context }),
  ].join('\n');
}

export function providerRequest(choice, prompt, context, question, library, personalKey) {
  const common = { prompt, context, mode: question ? 'explain' : 'edit' };
  if (choice === 'openai') return { ...common, provider: 'openai', model: gptModel };
  if (!isGeo(choice)) throw Error('Choose a connected model.');
  return {
    ...common,
    provider: 'geogpt',
    model: geoModels[choice].id,
    library: question && library,
    personalKey,
  };
}

export function parseEdit(text) {
  if (typeof text !== 'string' || text.length > 12000) throw Error('Paste a short JSON edit response.');
  try {
    return JSON.parse(
      text
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim(),
    );
  } catch {
    throw Error('Paste the complete JSON reply, including the opening and closing braces.');
  }
}
