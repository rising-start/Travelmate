import { describe, it, expect, vi } from 'vitest';
import { readStorage, writeStorage, removeStorage } from '../storage';

describe('storage 安全降级', () => {
  it('存储不可用时读返回默认值，写删不抛异常', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError');
    });

    expect(readStorage('session', 'k', '默认')).toBe('默认');
    expect(readStorage('local', 'k')).toBeNull();
    expect(() => writeStorage('session', 'k', 'v')).not.toThrow();
    expect(() => removeStorage('local', 'k')).not.toThrow();

    vi.restoreAllMocks();
  });
});
