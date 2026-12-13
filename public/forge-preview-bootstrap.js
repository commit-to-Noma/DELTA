if (
  ['localhost', '127.0.0.1', '::1', '[::1]'].includes(window.location.hostname) &&
  !window.__bridge
) {
  window.__bridge = { callBridge: async () => null };
}
