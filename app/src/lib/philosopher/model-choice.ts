/**
 * Which model answers the chatbot, as the person chose it: Apple's model on the
 * device, a model of their own (an Ollama server), or none, so that only the keyword
 * matcher and the text search are used. The app downloads no model in any case. A
 * model of their own is a server the person points the app at, and it answers by
 * network, so what they type goes there. That is why the address is checked (below).
 */
export type ModelChoice =
  | { kind: 'apple' }
  | { kind: 'ollama'; baseUrl: string; model: string }
  | { kind: 'keywords' };

/** What a person who has chosen nothing gets: Apple's model where there is one, and the keyword matcher where there is not. */
export const DEFAULT_MODEL_CHOICE: ModelChoice = { kind: 'apple' };

/** Where Ollama listens unless it is told otherwise. */
const OLLAMA_PORT = 11434;

const MAX_MODEL_NAME_LENGTH = 200;

export type AddressResult = { ok: true; baseUrl: string } | { ok: false; reason: string };

/** scheme, host (a name, an IPv4 address or an IPv6 address in brackets), optional port, and whatever follows. */
const ADDRESS = /^(https?):\/\/(\[[0-9a-f:]+\]|[a-z0-9._-]+)(?::(\d+))?(?:[/?#].*)?$/i;

const NOT_LOCAL = 'Only this device and your own network are allowed: use localhost, a .local name, or a private address such as 192.168.1.20.';

/** Addresses of a device on this device or a network of one's own (private ranges, and Tailscale's). */
function isPrivateIPv4(host: string): boolean {
  const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (parts === null) return false;
  const [a, b, c, d] = parts.slice(1).map(Number);
  if ([a, b, c, d].some((octet) => octet > 255)) return false;
  return (
    a === 127 || // this device
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) || // link-local
    (a === 100 && b >= 64 && b <= 127) // carrier-grade NAT, which is what Tailscale uses
  );
}

/** Whether a host is this device or on a network of one's own. A public name or address is not. */
function isLocalHost(host: string): boolean {
  if (host === '[::1]') return true;
  if (host.startsWith('[')) return false;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (/^\d+(\.\d+){3}$/.test(host)) return isPrivateIPv4(host);
  // A name with no dot is one the local network answers for ("macbook"). A number with no
  // dot is not a name: some systems read 2130706433 as 127.0.0.1, so it is refused.
  if (!host.includes('.')) return /[a-z]/.test(host);
  return false;
}

/**
 * The server an address names, as a base URL, or why it cannot be used. Takes what a
 * person types ("macbook.local", "192.168.1.20:11434", "http://localhost:11434/api/chat")
 * and keeps the scheme, host and port: http unless they wrote https, and port 11434 unless
 * they wrote another. Only this device and a network of one's own are allowed, so the app
 * can never be pointed at a public service, which would put what a person types in the
 * hands of a third party. No password in the address either.
 */
export function parseOllamaAddress(input: string): AddressResult {
  const text = input.trim();
  if (text === '') return { ok: false, reason: 'Enter the address of your Ollama server.' };

  const withScheme = text.includes('://') ? text : `http://${text}`;
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(withScheme)?.[1].toLowerCase();
  if (scheme !== 'http' && scheme !== 'https') return { ok: false, reason: 'Use an address that starts with http or https.' };

  const parts = ADDRESS.exec(withScheme);
  if (parts === null) return { ok: false, reason: 'Enter an address such as localhost:11434 or 192.168.1.20.' };

  const host = parts[2].toLowerCase();
  const port = parts[3] === undefined ? OLLAMA_PORT : Number(parts[3]);
  if (port < 1 || port > 65535) return { ok: false, reason: 'The port must be between 1 and 65535.' };
  if (!isLocalHost(host)) return { ok: false, reason: NOT_LOCAL };

  return { ok: true, baseUrl: `${scheme}://${host}:${port}` };
}

/**
 * A choice read from what was saved. What was saved is not trusted: a file that is
 * not JSON, is from another version, or was edited by hand gives the default, and an
 * address is checked again (so a rule tightened later applies to a choice saved before it).
 */
export function parseModelChoice(value: unknown): ModelChoice {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return DEFAULT_MODEL_CHOICE;
  const record = value as Record<string, unknown>;

  switch (record.kind) {
    case 'apple':
      return { kind: 'apple' };
    case 'keywords':
      return { kind: 'keywords' };
    case 'ollama': {
      if (typeof record.baseUrl !== 'string' || typeof record.model !== 'string') return DEFAULT_MODEL_CHOICE;
      const address = parseOllamaAddress(record.baseUrl);
      const model = record.model.trim();
      if (!address.ok || model === '' || model.length > MAX_MODEL_NAME_LENGTH) return DEFAULT_MODEL_CHOICE;
      return { kind: 'ollama', baseUrl: address.baseUrl, model };
    }
    default:
      return DEFAULT_MODEL_CHOICE;
  }
}

/** The choice in a few words, for the screen: the model's name for a model of one's own. */
export function describeModelChoice(choice: ModelChoice): string {
  switch (choice.kind) {
    case 'apple':
      return 'Apple, on this device';
    case 'keywords':
      return 'Keywords only';
    case 'ollama':
      return choice.model;
  }
}
