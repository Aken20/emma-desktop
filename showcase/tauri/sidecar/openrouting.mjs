// Which company answers a request sent through OpenRouter. OpenRouter picks one of the many that serve a model
// unless it's told which: Emma names one, so a model's speed, price and where the words go don't change from one
// request to the next. DeepInfra unless settings.json says otherwise (`openrouterOnly`: another company's
// OpenRouter name, or '' to let OpenRouter choose again).
// The sidecar puts the setting in EMMA_OPENROUTER_ONLY, which background agents (their own processes) inherit.
export const DEFAULT_ONLY = 'deepinfra';
const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** The company to keep to: the setting if it is one, DeepInfra if it's missing or malformed, none if it's ''. */
export function onlyFrom(value) {
  if (value === '') return '';
  return typeof value === 'string' && SLUG.test(value) ? value : DEFAULT_ONLY;
}

/**
 * Whether models reached through OpenRouter answer without reasoning first. Off unless settings.json says
 * `openrouterReasoning: 'on'`, which gives the choice back to each model's Effort setting. Reasoning makes a reply
 * slower and dearer, and some models reason by default unless told not to.
 * The sidecar puts the setting in EMMA_OPENROUTER_REASONING for background agents, as above.
 */
export const reasoningFrom = (value) => (value === 'on' ? 'on' : 'off');
export const noReasoning = (provider, setting = reasoningFrom(process.env.EMMA_OPENROUTER_REASONING)) => provider === 'openrouter' && setting !== 'on';

/**
 * Extra options for an Agent. For OpenRouter: the one company that may answer, with no falling back to another,
 * and reasoning switched off in so many words, since leaving the level out lets a model reason by default.
 */
export function routeOptions(provider, only = onlyFrom(process.env.EMMA_OPENROUTER_ONLY), reasoning = reasoningFrom(process.env.EMMA_OPENROUTER_REASONING)) {
  if (provider !== 'openrouter') return {};
  const extra = {
    ...(only ? { provider: { only: [only], allow_fallbacks: false } } : {}),
    ...(reasoning !== 'on' ? { reasoning: { enabled: false } } : {}),
  };
  return Object.keys(extra).length ? { providerOptions: extra } : {};
}
