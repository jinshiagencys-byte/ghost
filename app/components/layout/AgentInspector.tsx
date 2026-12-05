import { navigateWithAgentChatViewTransition } from "@agent-native/core/client/agent-chat";
import { useT } from "@agent-native/core/client/i18n";
import { focusAgentChat } from "@agent-native/toolkit/app/chat";
import { AgentSidebar } from "@agent-native/toolkit/app/chat";
import { type ReactNode, useEffect } from "react";
import { useLocation, useNavigate } from "react-router";

import { ChatComposerContextProvider } from "@/components/ChatComposerContext";
import { chatThreadPath, HOME_PATH } from "@/lib/chat-paths";
import { TAB_ID } from "@/lib/tab-id";

interface AgentInspectorProps {
  children: ReactNode;
  chatHomeHandoffActive: boolean;
  chatHomeHandoffPending: boolean;
}

const CHAT_SIDEBAR_STORAGE_KEY = "chat";
const CHAT_SIDEBAR_OPEN_PREF_KEY = `agent-native.${CHAT_SIDEBAR_STORAGE_KEY}.sidebar-open`;

/** Contextual inspector shell used on secondary chat routes. */
export function AgentInspector({
  children,
  chatHomeHandoffActive,
  chatHomeHandoffPending,
}: AgentInspectorProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const t = useT();
  const isHomeRoute = location.pathname === HOME_PATH;

  useEffect(() => {
    if (isHomeRoute || typeof window === "undefined") return;
    if (window.matchMedia("(max-width: 767px)").matches) return;
    try {
      const saved = window.localStorage.getItem(CHAT_SIDEBAR_OPEN_PREF_KEY);
      if (saved === "false") return;
    } catch {
      // Ignore storage access errors and still open on desktop workspace views.
    }
    window.dispatchEvent(new CustomEvent("agent-panel:open"));
  }, [isHomeRoute]);

  function openAskAgentFullscreen(threadId?: string) {
    focusAgentChat();
    navigateWithAgentChatViewTransition(navigate, chatThreadPath(threadId));
  }

  return (
    <AgentSidebar
      composerContextProvider={ChatComposerContextProvider}
      position="right"
      defaultOpen={!isHomeRoute}
      chatViewTransition
      chatViewTransitionHandoff={chatHomeHandoffPending}
      storageKey={CHAT_SIDEBAR_STORAGE_KEY}
      browserTabId={TAB_ID}
      openOnChatRunning={chatHomeHandoffActive}
      onFullscreenRequest={openAskAgentFullscreen}
      emptyStateText={t("chat.inspectEmptyState")}
      agentPageHref="/settings/agent"
      suggestions={[
        t("chat.inspectSuggestionCapabilities"),
        t("chat.inspectSuggestionHello"),
        t("chat.inspectSuggestionAction"),
      ]}
    >
      {children}
    </AgentSidebar>
  );
}
