// Preload script for Commander Desktop
window.addEventListener('DOMContentLoaded', () => {
  // Can expose desktop-specific helpers or bridge if needed
  window.__IS_ELECTRON__ = true;
});
