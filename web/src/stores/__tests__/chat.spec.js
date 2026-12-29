import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useChatStore } from '../chat';
import { useSessionStore } from '../session';
import * as api from '../../api/client';

vi.mock('../../api/client', () => ({
  fetchSession: vi.fn(),
  postChat: vi.fn(),
  postUpdateLocation: vi.fn(),
  postReverseGeocode: vi.fn(),
  getIpLocation: vi.fn()
}));

describe('chat store 消息发送', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('发送后同步服务端签发的 sessionId 并按类型分发结果', async () => {
    api.fetchSession.mockResolvedValue({ success: true, sessionId: 'token-A' });
    api.postChat.mockResolvedValue({
      success: true,
      sessionId: 'token-B',
      answer: '广州今天晴',
      thought: 'WeatherSkill'
    });

    const chat = useChatStore();
    const session = useSessionStore();
    await chat.sendMessage('广州天气');

    expect(session.sessionId).toBe('token-B');
    expect(chat.messages).toHaveLength(2);
    expect(chat.messages[0].type).toBe('user');
    expect(chat.messages[1].type).toBe('text');
    expect(chat.messages[1].content).toBe('广州今天晴');
    expect(chat.isTyping).toBe(false);
  });

  it('route 类型结果渲染为 route 消息并保存卡片数据', async () => {
    api.fetchSession.mockResolvedValue({ success: true, sessionId: 'token-A' });
    api.postChat.mockResolvedValue({
      success: true,
      sessionId: 'token-A',
      data: {
        type: 'route',
        origin: '广州',
        destination: '北京',
        schemes: [{ type: '驾车', duration: '20小时' }],
        recommended_index: 0
      }
    });

    const chat = useChatStore();
    await chat.sendMessage('从广州到北京怎么走');

    expect(chat.messages[1].type).toBe('route');
    expect(chat.messages[1].data.origin).toBe('广州');
  });

  it('needs_user_input 时按 session_info 更新等待态', async () => {
    api.fetchSession.mockResolvedValue({ success: true, sessionId: 'token-A' });
    api.postChat.mockResolvedValue({
      success: true,
      sessionId: 'token-A',
      needs_user_input: true,
      answer: '请问您从哪里出发？',
      session_info: { destination: '北京', waiting_for: 'origin' }
    });

    const chat = useChatStore();
    await chat.sendMessage('去北京');

    expect(chat.waitingFor).toBe('origin');
    expect(chat.pendingDestination).toBe('北京');
  });

  it('等待态下用户输入完整路线时原文透传，不被拼装破坏', async () => {
    api.fetchSession.mockResolvedValue({ success: true, sessionId: 'token-A' });
    api.postChat.mockResolvedValue({
      success: true,
      sessionId: 'token-A',
      answer: '已规划'
    });

    const chat = useChatStore();
    chat.waitingFor = 'destination';
    chat.pendingOrigin = '广州';
    await chat.sendMessage('从深圳到成都怎么走');

    expect(api.postChat).toHaveBeenCalledWith('从深圳到成都怎么走', 'token-A');
    expect(chat.messages[0].content).toBe('从深圳到成都怎么走');
  });

  it('并发发送时只有首个请求生效', async () => {
    api.fetchSession.mockResolvedValue({ success: true, sessionId: 'token-A' });
    let resolveFirst;
    api.postChat.mockImplementation(
      () =>
        new Promise(resolve => {
          resolveFirst = resolve;
        })
    );

    const chat = useChatStore();
    const first = chat.sendMessage('问题一');
    await chat.sendMessage('问题二');

    await vi.waitFor(() => {
      expect(api.postChat).toHaveBeenCalledTimes(1);
    });
    resolveFirst({ success: true, sessionId: 'token-A', answer: '回答一' });
    await first;
    expect(chat.messages).toHaveLength(2);
  });

  it('请求失败时展示错误并重置 isTyping', async () => {
    api.fetchSession.mockResolvedValue({ success: true, sessionId: 'token-A' });
    api.postChat.mockRejectedValue(new Error('网络错误'));

    const chat = useChatStore();
    await chat.sendMessage('问题');

    expect(chat.isTyping).toBe(false);
    expect(chat.messages.some(m => m.type === 'error')).toBe(true);
  });
});

describe('session store 会话与位置', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('重命名后继续发消息不会覆盖自定义名称', () => {
    const session = useSessionStore();
    session.syncSessionId('token-A');
    session.saveCurrentSession([{ type: 'user', content: '你好' }]);
    session.renameSession('token-A', '我的旅行计划');
    session.saveCurrentSession([
      { type: 'user', content: '你好' },
      { type: 'text', content: '您好' }
    ]);

    expect(session.sessions[0].name).toBe('我的旅行计划');
  });

  it('加载会话时恢复经纬度', () => {
    const session = useSessionStore();
    session.syncSessionId('token-A');
    session.setLocation('广州塔', 23.1, 113.3);
    session.saveCurrentSession([{ type: 'user', content: '附近美食' }]);
    session.clearLocation();
    session.loadSession('token-A');

    expect(session.currentLat).toBe(23.1);
    expect(session.currentLng).toBe(113.3);
  });
});
