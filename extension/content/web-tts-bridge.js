// Runs in ISOLATED world on https://textone.id.vn/* and https://www.textone.id.vn/*
// Automatically syncs newly generated realtime session codes from /realtime into the extension.
(() => {
  const TOKEN_SELECTOR = [
    'input[aria-label="Mã phiên"]',
    'input[aria-label="Session code"]',
    'textarea[aria-label="Mã phiên"]',
    'textarea[aria-label="Session code"]',
  ].join(', ');

  let lastSyncedToken = '';
  let observer = null;

  const stop = () => {
    observer?.disconnect();
    observer = null;
  };

  const checkRealtimeToken = () => {
    if (!chrome.runtime?.id) {
      stop();
      return;
    }
    if (!location.pathname.startsWith('/realtime')) return;
    const field = document.querySelector(TOKEN_SELECTOR);
    const token = field?.value?.trim() || '';
    if (!token || token === lastSyncedToken || !token.includes('.')) return;
    lastSyncedToken = token;
    chrome.runtime.sendMessage({
      target: 'background',
      type: 'sync-session-token',
      server: location.origin,
      token,
    }).catch(() => {
      if (!chrome.runtime?.id) stop();
    });
  };

  if (typeof MutationObserver === 'function' && document.documentElement) {
    observer = new MutationObserver(checkRealtimeToken);
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
  }
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', checkRealtimeToken, { once: true });
  } else {
    checkRealtimeToken();
  }
})();
