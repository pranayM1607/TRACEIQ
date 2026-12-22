import logging
from typing import Dict, Any, List, Optional, AsyncIterator, Tuple

from .context_retrieval_service import ContextRetrievalService
from .prompt_builder import PromptBuilder
from .conversation_service import conversation_service
from .failover_manager import failover_manager
from .quick_response import get_quick_response

logger = logging.getLogger(__name__)

class AssistantService:
    def __init__(self):
        self.context_service = ContextRetrievalService
        self.prompt_builder = PromptBuilder
        self.conv_service = conversation_service
        self.failover_mgr = failover_manager

    async def ask_assistant(
        self,
        session_id: str,
        user_query: str,
        active_route: Optional[str] = None,
        selected_node: Optional[str] = None,
        project_id: Optional[str] = None,
        is_demo_workspace: bool = False,
        architecture: Optional[Dict[str, Any]] = None,
        metrics: Optional[Dict[str, Any]] = None,
        simulation: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Executes a single-turn or multi-turn non-streaming query to the AI assistant.
        """
        sanitized_query = self.context_service.sanitize_user_input(user_query)

        # Fast-path for greetings and accidental inputs
        quick_resp = get_quick_response(sanitized_query)
        if quick_resp:
            self.conv_service.add_turn(session_id, "user", sanitized_query)
            self.conv_service.add_turn(session_id, "model", quick_resp)
            return {
                "session_id": session_id,
                "answer": quick_resp,
                "provider": "system",
                "masked_key": "local",
            }

        grounded_context = self.context_service.build_grounded_context(
            active_route=active_route,
            selected_node=selected_node,
            project_id=project_id,
            is_demo_workspace=is_demo_workspace,
            client_architecture=architecture,
            client_metrics=metrics,
            simulation_data=simulation,
        )

        augmented_prompt = self.prompt_builder.build_augmented_prompt(sanitized_query, grounded_context)
        system_instruction = self.prompt_builder.build_system_instruction()
        history = self.conv_service.get_history(session_id)

        answer_text, provider_name, masked_key = await self.failover_mgr.execute_with_failover(
            prompt=augmented_prompt,
            system_instruction=system_instruction,
            history=history,
            temperature=0.2,
        )

        # Update session memory
        self.conv_service.add_turn(session_id, "user", sanitized_query)
        self.conv_service.add_turn(session_id, "model", answer_text)

        return {
            "session_id": session_id,
            "answer": answer_text,
            "provider": provider_name,
            "masked_key": masked_key,
        }

    async def stream_assistant(
        self,
        session_id: str,
        user_query: str,
        active_route: Optional[str] = None,
        selected_node: Optional[str] = None,
        project_id: Optional[str] = None,
        is_demo_workspace: bool = False,
        architecture: Optional[Dict[str, Any]] = None,
        metrics: Optional[Dict[str, Any]] = None,
        simulation: Optional[Dict[str, Any]] = None,
    ) -> AsyncIterator[Dict[str, Any]]:
        """
        Yields streaming chunks for SSE transport, maintaining conversation memory.
        """
        sanitized_query = self.context_service.sanitize_user_input(user_query)

        # Fast-path for greetings and accidental inputs
        quick_resp = get_quick_response(sanitized_query)
        if quick_resp:
            self.conv_service.add_turn(session_id, "user", sanitized_query)
            self.conv_service.add_turn(session_id, "model", quick_resp)
            yield {"type": "start", "provider": "system", "masked_key": "local"}
            yield {"type": "chunk", "delta": quick_resp}
            yield {"type": "done", "provider": "system", "masked_key": "local"}
            return

        grounded_context = self.context_service.build_grounded_context(
            active_route=active_route,
            selected_node=selected_node,
            project_id=project_id,
            is_demo_workspace=is_demo_workspace,
            client_architecture=architecture,
            client_metrics=metrics,
            simulation_data=simulation,
        )

        augmented_prompt = self.prompt_builder.build_augmented_prompt(sanitized_query, grounded_context)
        system_instruction = self.prompt_builder.build_system_instruction()
        history = self.conv_service.get_history(session_id)

        full_response = []
        async for event in self.failover_mgr.stream_with_failover(
            prompt=augmented_prompt,
            system_instruction=system_instruction,
            history=history,
            temperature=0.2,
        ):
            if event.get("type") == "chunk":
                full_response.append(event.get("delta", ""))
            yield event

        # On successful completion, update session memory
        completed_text = "".join(full_response).strip()
        if completed_text:
            self.conv_service.add_turn(session_id, "user", sanitized_query)
            self.conv_service.add_turn(session_id, "model", completed_text)

# Global singleton
assistant_service = AssistantService()
