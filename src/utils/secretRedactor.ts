/**
 * Deterministic credential and secret redaction utility for TRACEIQ.
 * Prevents hardcoded passwords, tokens, API keys, private keys, and datasource
 * usernames from leaking into extracted source evidence snippets, UI tables,
 * previews, or exported PDF/DOCX/JSON reports while preserving non-secret
 * connection URLs, hostnames, ports, and schema identifiers.
 */

export const SENSITIVE_REDACTED_TOKEN = '[REDACTED]';

export interface SecretRedactionResult {
  redacted: string;
  secretsDetectedCount: number;
  matchedKeys: string[];
}

const SAFE_PLACEHOLDER_RE =
  /^(?:\$\{[^}]+\}|\$[A-Za-z_][A-Za-z0-9_]*|\{\{[^}]+\}\}|<[^>]+>|\[REDACTED\]|changeme|example|placeholder|null|undefined|false|true)$/i;

const KEY_VALUE_SECRET_RE =
  /(^|[\r\n\t ,;{])(["']?(?:[A-Za-z0-9_.-]+\.)*(?:password|passwd|pwd|db[_-]?pass(?:word)?|secret|client[_-]?secret|jwt[_-]?secret|api[_-]?key|apikey|access[_-]?key|secret[_-]?key|private[_-]?key|auth[_-]?token|access[_-]?token|refresh[_-]?token|bearer[_-]?token|datasource\.username|db\.username|db[_-]?user|spring\.security\.user\.name|username)["']?\s*[:=]\s*)(["']?)([^,\r\n"'`#};]+)\3/gi;

const URI_CREDENTIALS_RE =
  /\b((?:https?|postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp|amqps|jdbc:[a-z0-9:+-]+):\/\/)([^\s:/@"'`]+):([^\s@"'`]+)@/gi;

const URI_QUERY_SECRET_RE =
  /([?&](?:password|passwd|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|username|user)=)([^&\s"']+)/gi;

const BEARER_HEADER_RE = /\b(Bearer\s+)([A-Za-z0-9\-._~+/]+=*)/gi;

const PRIVATE_KEY_BLOCK_RE =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;

const KNOWN_TOKEN_PREFIX_RE =
  /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z\-_]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g;

function normalizeKeyLabel(prefixAssignment: string): string {
  return prefixAssignment.replace(/["':=\s]+$/g, '').replace(/^["']+/, '').trim();
}

function looksLikeCodeExpression(rawVal: string): boolean {
  const v = rawVal.trim();
  // Avoid false positives on source code like `user.password = dto.getPassword()`
  return (
    v.includes('(') ||
    v.includes('->') ||
    v.startsWith('this.') ||
    v.startsWith('process.env') ||
    v.startsWith('os.environ') ||
    v.startsWith('System.getenv')
  );
}

/**
 * Redacts hardcoded credentials and tokens from configuration blocks and source snippets.
 */
export function redactSensitiveText(input: string): SecretRedactionResult {
  if (!input) {
    return { redacted: input, secretsDetectedCount: 0, matchedKeys: [] };
  }

  let output = input;
  let secretsDetectedCount = 0;
  const matchedKeys = new Set<string>();

  output = output.replace(PRIVATE_KEY_BLOCK_RE, () => {
    secretsDetectedCount += 1;
    matchedKeys.add('private_key_block');
    return '-----BEGIN PRIVATE KEY-----\n[REDACTED]\n-----END PRIVATE KEY-----';
  });

  output = output.replace(URI_CREDENTIALS_RE, (_full, scheme: string) => {
    secretsDetectedCount += 1;
    matchedKeys.add('uri_credentials');
    return `${scheme}${SENSITIVE_REDACTED_TOKEN}:${SENSITIVE_REDACTED_TOKEN}@`;
  });

  output = output.replace(URI_QUERY_SECRET_RE, (full, prefix: string, rawVal: string) => {
    if (SAFE_PLACEHOLDER_RE.test(rawVal.trim())) {
      return full;
    }
    secretsDetectedCount += 1;
    matchedKeys.add(prefix.replace(/^[?&]|=$/g, ''));
    return `${prefix}${SENSITIVE_REDACTED_TOKEN}`;
  });

  output = output.replace(
    KEY_VALUE_SECRET_RE,
    (full, lead: string, assignment: string, quote: string, rawVal: string) => {
      const trimmed = rawVal.trim();
      if (!trimmed || SAFE_PLACEHOLDER_RE.test(trimmed) || looksLikeCodeExpression(trimmed)) {
        return full;
      }
      secretsDetectedCount += 1;
      const keyLabel = normalizeKeyLabel(assignment);
      if (keyLabel) {
        matchedKeys.add(keyLabel);
      }
      return `${lead}${assignment}${quote}${SENSITIVE_REDACTED_TOKEN}${quote}`;
    }
  );

  output = output.replace(BEARER_HEADER_RE, (full, prefix: string, token: string) => {
    if (token === SENSITIVE_REDACTED_TOKEN || token.length < 8) {
      return full;
    }
    secretsDetectedCount += 1;
    matchedKeys.add('bearer_token');
    return `${prefix}${SENSITIVE_REDACTED_TOKEN}`;
  });

  output = output.replace(KNOWN_TOKEN_PREFIX_RE, () => {
    secretsDetectedCount += 1;
    matchedKeys.add('token_literal');
    return SENSITIVE_REDACTED_TOKEN;
  });

  return {
    redacted: output,
    secretsDetectedCount,
    matchedKeys: Array.from(matchedKeys),
  };
}

export function redactString(input?: string): string | undefined {
  if (input === undefined) return undefined;
  if (!input) return input;
  return redactSensitiveText(input).redacted;
}

export function detectPlaintextSecrets(input?: string): boolean {
  if (!input) return false;
  return redactSensitiveText(input).secretsDetectedCount > 0;
}
