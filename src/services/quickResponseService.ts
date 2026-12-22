/**
 * Fast-path response service for greetings and accidental input validation.
 * Intercepts common user inputs before triggering network LLM calls.
 */

const GREETING_RESPONSES: Record<string, string> = {
  hi: "Hi! I'm TraceIQ Copilot. I'm here to help you understand the architecture and dependencies of your uploaded project. What would you like to know?",
  hello: "Hello! I'm TraceIQ Copilot. I can help you explore your project's architecture, dependencies, and potential risks.",
  'good morning': "Good morning! I'm TraceIQ Copilot. How can I help you understand your software architecture today?",
  'good afternoon': "Good afternoon! I'm TraceIQ Copilot. What would you like to explore in your project?",
  'good evening': "Good evening! I'm TraceIQ Copilot. I'm ready to help you understand your project's architecture.",
  'good night': "Good night! Have a great rest. TraceIQ Copilot will be here whenever you need help with your project.",
};

const LEGITIMATE_TECH_TERMS = new Set([
  'api', 'spof', 'spofs', 'why', 'db', 'sql', 'nosql', 'rpc', 'grpc', 'rest',
  'http', 'https', 'tcp', 'udp', 'jwt', 'json', 'yaml', 'xml', 'sdk', 'cli',
  'ci', 'cd', 'k8s', 'cpu', 'ram', 'io', 'orm', 'cqrs', 'acid', 'base', 'ca',
  'dns', 'ssl', 'tls', 'ip', 'vpc', 'aws', 'gcp', 'azure', 'docker', 'redis',
  'kafka', 'stripe', 'auth', 'cache', 'microservice', 'monolith', 'mesh',
]);

const QUESTION_STARTERS = new Set([
  'why', 'how', 'what', 'who', 'when', 'which', 'yes', 'no', 'ok', 'sure', 'thanks', 'thank'
]);

export function detectGreeting(cleanText: string): string | null {
  const t = cleanText.toLowerCase().trim().replace(/[!?.,]+$/, '').trim();

  if (['hi', 'hey', 'hi there', 'hey there', 'hi copilot', 'hey copilot', 'hi traceiq'].includes(t)) {
    return GREETING_RESPONSES.hi;
  }
  if (['hello', 'hello there', 'hello copilot', 'hello traceiq'].includes(t)) {
    return GREETING_RESPONSES.hello;
  }
  if (['good morning', 'morning', 'good morning copilot', 'good morning traceiq'].includes(t)) {
    return GREETING_RESPONSES['good morning'];
  }
  if (['good afternoon', 'afternoon', 'good afternoon copilot'].includes(t)) {
    return GREETING_RESPONSES['good afternoon'];
  }
  if (['good evening', 'evening', 'good evening copilot'].includes(t)) {
    return GREETING_RESPONSES['good evening'];
  }
  if (['good night', 'goodnight', 'night', 'good night copilot'].includes(t)) {
    return GREETING_RESPONSES['good night'];
  }
  return null;
}

export function detectRandomInput(rawText: string): string | null {
  const cleanLower = rawText.trim().toLowerCase();

  // Multi-word inputs must be processed by the architecture assistant (never random)
  const words = cleanLower.split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    return null;
  }

  // Strip punctuation for single-token inspection
  const token = cleanLower.replace(/[?!.,;:'"`~@#$%^&*()_+=<>{}[\]|/\\]/g, '').trim();
  if (!token) {
    return null;
  }

  // Legitimate technical terms or question words
  if (LEGITIMATE_TECH_TERMS.has(token) || QUESTION_STARTERS.has(token)) {
    return null;
  }

  // Obvious keyboard walks
  if (token.includes('asdf')) {
    return 'It looks like you entered some random characters. No worries! Please check your message and try again.';
  }
  if (token.includes('qwerty')) {
    return "That doesn't look like a meaningful question. Please check your text and send it again.";
  }
  if (token.includes('zxcvb')) {
    return 'It looks like you entered some random characters. No worries! Please check your message and try again.';
  }

  // Repeated characters or number patterns (e.g., "aaaaaaa111111", "aaaaa11111")
  if (/(.)\1{4,}/.test(token)) {
    return 'Your message may have been entered accidentally. Please recheck it and try again.';
  }
  if (/^[a-z]{3,}\d{3,}$/.test(token) && /(.)\1{2,}/.test(token)) {
    return 'Your message may have been entered accidentally. Please recheck it and try again.';
  }

  // Long non-vowel consonant strings (7+ chars)
  const vowels = new Set(['a', 'e', 'i', 'o', 'u', 'y']);
  if (token.length >= 7 && ![...token].some((c) => vowels.has(c))) {
    return 'It looks like you entered some random characters. No worries! Please check your message and try again.';
  }

  return null;
}

export function getQuickResponse(text: string): string | null {
  const greeting = detectGreeting(text);
  if (greeting) return greeting;

  const randomWarning = detectRandomInput(text);
  if (randomWarning) return randomWarning;

  return null;
}
