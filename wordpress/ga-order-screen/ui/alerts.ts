/** Optional alerts: a short tone (off by default) and browser notifications after the user allows them. */

export const store = {
  get(k: string): string | null { try { return window.localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { window.localStorage.setItem(k, v); } catch { /* private mode */ } },
};

let ctx: AudioContext | null = null;
/** Two soft tones generated in the browser; no audio file is loaded. */
export function beep() {
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    ctx = ctx ?? new AC();
    const t = ctx.currentTime;
    [880, 1320].forEach((f, i) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.18, t + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.16);
      o.connect(g).connect(ctx!.destination);
      o.start(t + i * 0.18); o.stop(t + i * 0.18 + 0.17);
    });
  } catch { /* audio not available */ }
}

export function notificationsAvailable() { return typeof window !== 'undefined' && 'Notification' in window; }

export function notify(title: string, body: string) {
  if (!notificationsAvailable() || Notification.permission !== 'granted') return;
  try { new Notification(title, { body, tag: title }); } catch { /* some browsers need a service worker */ }
}
