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

/** Extra options for an Agent: for OpenRouter, the one company that may answer, and no falling back to another. */
export function routeOptions(provider, only = onlyFrom(process.env.EMMA_OPENROUTER_ONLY)) {
  if (provider !== 'openrouter' || !only) return {};
  return { providerOptions: { provider: { only: [only], allow_fallbacks: false } } };
}
