import { getModelsForProvider } from '@kenkaiiii/gg-core';

const astra = 'gpt-6.3-astra';
const replacements = new Map([
  ['openai:gpt-6.2-astra', astra], ['openai:gpt-6.2-astra-fast', `${astra}-fast`],
  ['gemini:gemini-4-argon', 'gemini-4-neon'], ['gemini:gemini-3-flash', 'gemini-3.6-flash'],
  ['openrouter:qwen/qwen3.8-max', 'qwen/qwen3.8-max-0902'],
]);

// Only replace a retired choice if its successor is listed on the same endpoint.
export function updateModelPicks(config) {
  const replace = (provider, id) => {
    const next = replacements.get(`${provider}:${id}`);
    if (!next) return id;
    const available = getModelsForProvider(provider).map(m => m.id);
    return !available.includes(id) && available.includes(next) ? next : id;
  };
  const replaceSpec = spec => {
    if (!replacements.has(spec)) return spec;
    const [provider, id] = spec.split(':');
    return `${provider}:${replace(provider, id)}`;
  };
  config.model = replace(config.provider, config.model);
  for (const [provider, id] of Object.entries(config.lastModels ?? {})) config.lastModels[provider] = replace(provider, id);
  for (const slots of [config.heavy, config.crew, config.fallbacks]) {
    if (slots && typeof slots === 'object') for (const [key, spec] of Object.entries(slots)) slots[key] = replaceSpec(spec);
  }
}
