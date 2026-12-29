import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { fetchSession, postUpdateLocation } from '../api/client';
import { readStorage, writeStorage, removeStorage } from '../utils/storage';

const SESSION_STORAGE_KEY = 'travel-assistant-sessions';
const LOCATION_STORAGE_KEY = 'currentLocation';
const LAT_STORAGE_KEY = 'currentLat';
const LNG_STORAGE_KEY = 'currentLng';
const MAX_SESSIONS = 10;
const MAX_MESSAGES_PER_SESSION = 50;

function readSessions() {
  try {
    const raw = readStorage('session', SESSION_STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export const useSessionStore = defineStore('session', () => {
  const sessionId = ref(null);
  let sessionIdPromise = null;
  let sessionIdGeneration = 0;
  let pendingLocationSync = null;

  const sessions = ref(readSessions());
  const currentLocation = ref(
    readStorage('session', LOCATION_STORAGE_KEY, '点击定位')
  );
  const currentLat = ref(readStorage('session', LAT_STORAGE_KEY));
  const currentLng = ref(readStorage('session', LNG_STORAGE_KEY));

  watch(
    sessions,
    value => {
      try {
        writeStorage('session', SESSION_STORAGE_KEY, JSON.stringify(value));
      } catch {
        // 存储不可用时忽略
      }
    },
    { deep: true }
  );

  const groupedSessions = computed(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const sevenDaysAgo = new Date(today);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const sorted = [...sessions.value].sort(
      (a, b) => b.lastActive - a.lastActive
    );
    return {
      today: sorted.filter(s => new Date(s.lastActive) >= today),
      yesterday: sorted.filter(
        s =>
          new Date(s.lastActive) >= yesterday && new Date(s.lastActive) < today
      ),
      sevenDays: sorted.filter(
        s =>
          new Date(s.lastActive) >= sevenDaysAgo &&
          new Date(s.lastActive) < yesterday
      )
    };
  });

  async function ensureSessionId(force = false) {
    if (force) {
      sessionIdGeneration += 1;
      sessionId.value = null;
      sessionIdPromise = null;
    }
    if (sessionId.value) {
      return sessionId.value;
    }
    if (!sessionIdPromise) {
      const generation = sessionIdGeneration;
      sessionIdPromise = (async () => {
        try {
          const data = await fetchSession();
          const issued = data && data.sessionId ? data.sessionId : null;
          if (generation === sessionIdGeneration) {
            sessionId.value = issued;
            sessionIdPromise = null;
          }
          return issued;
        } catch {
          if (generation === sessionIdGeneration) {
            sessionIdPromise = null;
          }
          return null;
        }
      })();
    }
    return sessionIdPromise;
  }

  function syncSessionId(token) {
    if (token) {
      sessionId.value = token;
    }
  }

  async function syncPendingLocation() {
    if (!pendingLocationSync) {
      return;
    }
    const payload = pendingLocationSync;
    try {
      await postUpdateLocation({
        sessionId: await ensureSessionId(),
        ...payload
      });
      pendingLocationSync = null;
    } catch {
      // 保留待同步数据，下次发送时重试
    }
  }

  function saveCurrentSession(messages) {
    const list = messages.slice(-MAX_MESSAGES_PER_SESSION).map(m => ({
      type: m.type,
      content: m.content || '',
      data: m.data || null,
      timestamp: m.timestamp || Date.now()
    }));
    const index = sessions.value.findIndex(s => s.id === sessionId.value);
    const existing = index >= 0 ? sessions.value[index] : null;
    const data = {
      id: sessionId.value,
      name:
        (existing && existing.name) || `会话 ${new Date().toLocaleString()}`,
      messages: list,
      lastActive: Date.now(),
      location: currentLocation.value,
      lat: currentLat.value,
      lng: currentLng.value
    };
    if (index >= 0) {
      sessions.value[index] = data;
    } else {
      sessions.value.push(data);
      if (sessions.value.length > MAX_SESSIONS) {
        sessions.value.shift();
      }
    }
  }

  function loadSession(id) {
    const found = sessions.value.find(s => s.id === id);
    if (!found) {
      return null;
    }
    sessionId.value = found.id;
    currentLocation.value = found.location || '点击定位';
    writeStorage('session', LOCATION_STORAGE_KEY, currentLocation.value);
    if (found.lat !== undefined && found.lng !== undefined) {
      setLocation(currentLocation.value, found.lat, found.lng);
    } else {
      currentLat.value = null;
      currentLng.value = null;
      removeStorage('session', LAT_STORAGE_KEY);
      removeStorage('session', LNG_STORAGE_KEY);
    }
    return found;
  }

  function loadMostRecentSession() {
    if (sessions.value.length === 0) {
      return null;
    }
    const sorted = [...sessions.value].sort(
      (a, b) => b.lastActive - a.lastActive
    );
    return loadSession(sorted[0].id);
  }

  function renameSession(id, name) {
    const found = sessions.value.find(s => s.id === id);
    if (found && name && name.trim()) {
      found.name = name.trim();
    }
  }

  function deleteSession(id) {
    sessions.value = sessions.value.filter(s => s.id !== id);
  }

  function setLocation(location, lat = null, lng = null) {
    currentLocation.value = location;
    writeStorage('session', LOCATION_STORAGE_KEY, location);
    if (lat !== null && lng !== null) {
      currentLat.value = lat;
      currentLng.value = lng;
      writeStorage('session', LAT_STORAGE_KEY, lat);
      writeStorage('session', LNG_STORAGE_KEY, lng);
    } else {
      currentLat.value = null;
      currentLng.value = null;
      removeStorage('session', LAT_STORAGE_KEY);
      removeStorage('session', LNG_STORAGE_KEY);
    }
  }

  function clearLocation() {
    currentLocation.value = '点击定位';
    currentLat.value = null;
    currentLng.value = null;
    pendingLocationSync = null;
    removeStorage('session', LOCATION_STORAGE_KEY);
    removeStorage('session', LAT_STORAGE_KEY);
    removeStorage('session', LNG_STORAGE_KEY);
  }

  async function updateLocation(location, lat = null, lng = null) {
    setLocation(location, lat, lng);
    const payload = { location, lat, lng };
    try {
      const id = await ensureSessionId();
      if (!id) {
        pendingLocationSync = payload;
        return;
      }
      await postUpdateLocation({ sessionId: id, ...payload });
      pendingLocationSync = null;
    } catch {
      pendingLocationSync = payload;
    }
  }

  return {
    sessionId,
    sessions,
    currentLocation,
    currentLat,
    currentLng,
    groupedSessions,
    ensureSessionId,
    syncSessionId,
    syncPendingLocation,
    saveCurrentSession,
    loadSession,
    loadMostRecentSession,
    renameSession,
    deleteSession,
    setLocation,
    clearLocation,
    updateLocation
  };
});
