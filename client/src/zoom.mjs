function preventZoom(event) {
  if (event.ctrlKey || event.metaKey) {
    if (event.type === 'wheel' || ['+', '-', '=', '0', 'Add', 'Subtract'].includes(event.key) ||
        ['NumpadAdd', 'NumpadSubtract'].includes(event.code)) event.preventDefault();
  }
}
function preventGesture(event) { event.preventDefault(); }
window.addEventListener('keydown', preventZoom, { passive: false });
window.addEventListener('wheel', preventZoom, { passive: false });
window.addEventListener('gesturestart', preventGesture, { passive: false });
window.addEventListener('gesturechange', preventGesture, { passive: false });
