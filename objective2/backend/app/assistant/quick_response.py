import re
from typing import Optional

GREETING_RESPONSES = {
    "hi": "Hi! I'm TraceIQ Copilot. I'm here to help you understand the architecture and dependencies of your uploaded project. What would you like to know?",
    "hello": "Hello! I'm TraceIQ Copilot. I can help you explore your project's architecture, dependencies, and potential risks.",
    "good morning": "Good morning! I'm TraceIQ Copilot. How can I help you understand your software architecture today?",
    "good afternoon": "Good afternoon! I'm TraceIQ Copilot. What would you like to explore in your project?",
    "good evening": "Good evening! I'm TraceIQ Copilot. I'm ready to help you understand your project's architecture.",
    "good night": "Good night! Have a great rest. TraceIQ Copilot will be here whenever you need help with your project.",
}

# Common technical terms that must NEVER be treated as random input
LEGITIMATE_TECH_TERMS = {
    "api", "spof", "spofs", "why", "db", "sql", "nosql", "rpc", "grpc", "rest",
    "http", "https", "tcp", "udp", "jwt", "json", "yaml", "xml", "sdk", "cli",
    "ci", "cd", "k8s", "cpu", "ram", "io", "orm", "cqrs", "acid", "base", "ca",
    "dns", "ssl", "tls", "ip", "vpc", "aws", "gcp", "azure", "docker", "redis",
    "kafka", "stripe", "auth", "cache", "microservice", "monolith", "mesh",
}

def detect_greeting(clean_text: str) -> Optional[str]:
    # Normalize: lowercase, strip punctuation and whitespace
    t = clean_text.lower().strip().rstrip("!?.,").strip()
    
    if t in ("hi", "hey", "hi there", "hey there", "hi copilot", "hey copilot", "hi traceiq"):
        return GREETING_RESPONSES["hi"]
    if t in ("hello", "hello there", "hello copilot", "hello traceiq"):
        return GREETING_RESPONSES["hello"]
    if t in ("good morning", "morning", "good morning copilot", "good morning traceiq"):
        return GREETING_RESPONSES["good morning"]
    if t in ("good afternoon", "afternoon", "good afternoon copilot"):
        return GREETING_RESPONSES["good afternoon"]
    if t in ("good evening", "evening", "good evening copilot"):
        return GREETING_RESPONSES["good evening"]
    if t in ("good night", "goodnight", "night", "good night copilot"):
        return GREETING_RESPONSES["good night"]
    return None

def detect_random_input(raw_text: str) -> Optional[str]:
    t = raw_text.strip()
    clean_lower = t.lower()
    
    # 1. Conservative safety check: if multiple words, allow it
    words = clean_lower.split()
    if len(words) > 1:
        return None
        
    # Strip common punctuation for analysis of single token
    token = re.sub(r"[?!.,;:'\"`~@#$%^&*()_+=<>{}\[\]|/\\]", "", clean_lower).strip()
    if not token:
        return None
        
    # 2. Check if it's a legitimate technical term or common short question word
    if token in LEGITIMATE_TECH_TERMS:
        return None
    if token in ("why", "how", "what", "who", "when", "which", "yes", "no", "ok", "sure", "thanks", "thank"):
        return None
        
    # 3. Check for obvious keyboard walks:
    if "asdf" in token:
        return "It looks like you entered some random characters. No worries! Please check your message and try again."
    if "qwerty" in token:
        return "That doesn't look like a meaningful question. Please check your text and send it again."
    if "zxcvb" in token:
        return "It looks like you entered some random characters. No worries! Please check your message and try again."
        
    # 4. Check for repeated characters/numbers (e.g. "aaaaaaa111111", "aaaaa11111", "aaaaaa", "111111")
    if re.search(r"(.)\1{4,}", token):
        return "Your message may have been entered accidentally. Please recheck it and try again."
    if re.search(r"^[a-z]{3,}\d{3,}$", token) and re.search(r"(.)\1{2,}", token):
        return "Your message may have been entered accidentally. Please recheck it and try again."
            
    # 5. Long string of consonants with no vowels (len >= 7) that is not an acronym
    vowels = set("aeiouy")
    if len(token) >= 7 and not any(c in vowels for c in token):
        return "It looks like you entered some random characters. No worries! Please check your message and try again."

    return None

def get_quick_response(text: str) -> Optional[str]:
    """
    Returns immediate response for greetings or random input, or None if query should proceed to LLM.
    """
    greeting = detect_greeting(text)
    if greeting:
        return greeting
    random_resp = detect_random_input(text)
    if random_resp:
        return random_resp
    return None
