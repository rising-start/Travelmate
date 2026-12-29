const REQUEST_TIMEOUT_MS = 30000;

async function request(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error('服务器返回格式错误');
    }
    if (!response.ok) {
      throw new Error((data && data.error) || '服务器错误');
    }
    if (data && data.success === false) {
      throw new Error(data.error || '请求失败');
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function post(url, body) {
  return request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

export function fetchSession() {
  return request('/api/session', { method: 'POST' });
}

export function postChat(message, sessionId) {
  return post('/api/chat', { message, sessionId });
}

export function postUpdateLocation({ sessionId, location, lat, lng }) {
  return post('/api/update-location', { sessionId, location, lat, lng });
}

export function postReverseGeocode(latitude, longitude) {
  return post('/api/reverse-geocode', { latitude, longitude });
}

export function getIpLocation() {
  return request('/api/ip-location');
}

export function searchPoi(params) {
  return post('/api/poi/search', params);
}
