import { defineStore } from 'pinia';
import { ref } from 'vue';
import { postChat } from '../api/client';
import { useSessionStore } from './session';

export const ROUTE_PLANNING_CMD = '__ROUTE_PLANNING__';

let messageSeq = 0;
function nextId() {
  messageSeq += 1;
  return `m_${Date.now()}_${messageSeq}`;
}

export const useChatStore = defineStore('chat', () => {
  const messages = ref([]);
  const isTyping = ref(false);
  const waitingFor = ref(null);
  const pendingOrigin = ref(null);
  const pendingDestination = ref(null);
  let requestSeq = 0;

  function appendMessage(type, content, data = null) {
    const item = {
      id: nextId(),
      type,
      content: content || '',
      data,
      timestamp: Date.now()
    };
    messages.value.push(item);
    return item;
  }

  function clearWaitingState() {
    waitingFor.value = null;
    pendingOrigin.value = null;
    pendingDestination.value = null;
  }

  function handleNeedsUserInput(result) {
    clearWaitingState();
    const info = result.session_info;
    if (info) {
      if (info.origin) {
        pendingOrigin.value = info.origin;
      }
      if (info.destination) {
        pendingDestination.value = info.destination;
      }
      waitingFor.value = info.waiting_for;
    }
    appendMessage('text', result.answer);
  }

  function dispatchResult(result) {
    if (result.needs_user_input) {
      handleNeedsUserInput(result);
    } else if (result.data && result.data.type === 'route') {
      const answerText = `从 ${result.data.origin} 到 ${result.data.destination} 的出行方案`;
      appendMessage('route', answerText, result.data);
    } else if (result.data && result.data.type === 'poi') {
      const answerText = `在 ${result.data.center} 附近找到以下 ${result.data.keywords}`;
      appendMessage('poi', answerText, result.data);
    } else {
      appendMessage('text', result.answer);
    }
  }

  async function sendRawMessage(rawText, displayText = rawText) {
    if (isTyping.value) {
      return;
    }
    const seq = ++requestSeq;
    const session = useSessionStore();
    appendMessage('user', displayText);
    isTyping.value = true;
    try {
      const sessionId = await session.ensureSessionId();
      const result = await postChat(rawText, sessionId);
      if (seq !== requestSeq) {
        return;
      }
      session.syncSessionId(result && result.sessionId);
      await session.syncPendingLocation();
      isTyping.value = false;
      if (!result.needs_user_input) {
        clearWaitingState();
      }
      dispatchResult(result);
      session.saveCurrentSession(messages.value);
    } catch {
      if (seq !== requestSeq) {
        return;
      }
      isTyping.value = false;
      clearWaitingState();
      appendMessage('error', '发送消息失败，请稍后重试');
    }
  }

  async function sendMessage(input) {
    const message = String(input || '').trim();
    if (!message) {
      return;
    }
    await sendRawMessage(message, message);
  }

  function sendSpecialMessage(command, displayText) {
    return sendRawMessage(command, displayText);
  }

  function loadMessages(list) {
    const items = Array.isArray(list) ? list : [];
    messages.value = items.map(m => ({
      id: nextId(),
      type: m.type || 'text',
      content: m.content || '',
      data: m.data || null,
      timestamp: m.timestamp || Date.now()
    }));
    clearWaitingState();
  }

  function clearChat() {
    requestSeq += 1;
    isTyping.value = false;
    messages.value = [];
    clearWaitingState();
  }

  return {
    messages,
    isTyping,
    waitingFor,
    pendingOrigin,
    pendingDestination,
    sendMessage,
    sendSpecialMessage,
    loadMessages,
    clearWaitingState,
    handleNeedsUserInput,
    clearChat
  };
});
