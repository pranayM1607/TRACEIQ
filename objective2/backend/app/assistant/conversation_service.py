import threading
from typing import Dict, List, Optional

class ConversationService:
    """
    Maintains in-memory conversation histories for multi-turn assistant sessions.
    Limits history depth to prevent token budget exhaustion.
    """
    def __init__(self, max_turns: int = 10):
        self.max_turns = max_turns
        self._sessions: Dict[str, List[Dict[str, str]]] = {}
        self._lock = threading.Lock()

    def get_history(self, session_id: str) -> List[Dict[str, str]]:
        with self._lock:
            return list(self._sessions.get(session_id, []))

    def add_turn(self, session_id: str, role: str, content: str) -> None:
        if not session_id or not content.strip():
            return
        with self._lock:
            if session_id not in self._sessions:
                self._sessions[session_id] = []
            
            history = self._sessions[session_id]
            history.append({"role": role, "content": content.strip()})
            
            # Keep only the last `max_turns`
            if len(history) > self.max_turns:
                self._sessions[session_id] = history[-self.max_turns:]

    def clear_session(self, session_id: str) -> None:
        with self._lock:
            if session_id in self._sessions:
                del self._sessions[session_id]

# Global singleton
conversation_service = ConversationService()
