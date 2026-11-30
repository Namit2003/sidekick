// Keep the phone screen on while the dashboard is visible.

export function keepAwake(): () => void {
  let lock: WakeLockSentinel | null = null;

  const request = async () => {
    if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
    try {
      lock = await navigator.wakeLock.request("screen");
    } catch {
      // Denied (e.g. battery saver). The screen will follow the phone's timeout.
    }
  };

  request();
  document.addEventListener("visibilitychange", request);
  return () => {
    document.removeEventListener("visibilitychange", request);
    lock?.release();
  };
}
