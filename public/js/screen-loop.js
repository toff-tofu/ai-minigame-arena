import { DT } from './sim/constants.js';

const BATTLE_STEP_MS = DT * 1000;
const BACKGROUND_INTERVAL_MS = 250;
const CATCH_UP_BUDGET_MS = 8;

export function startScreenLoop(getScreen, host = globalThis) {
  const { document, performance } = host;
  let last = performance.now();
  let catchingUp = false;
  let cancelScheduled;

  function catchUpBattle(screen, now) {
    const deadline = performance.now() + CATCH_UP_BUDGET_MS;
    // Keep the elapsed time when background timers are throttled. The individual
    // battle steps still run at the normal simulation rate, including hitstop.
    while (screen?.backgroundBattle && last + BATTLE_STEP_MS <= now) {
      last += BATTLE_STEP_MS;
      screen.stepBattle(DT, false, last);
      if (performance.now() >= deadline) return false;
    }
    if (!screen?.backgroundBattle) last = now;
    return true;
  }

  function schedule(retry = false) {
    if (!document.hidden) {
      const id = host.requestAnimationFrame(loop);
      cancelScheduled = () => host.cancelAnimationFrame(id);
    } else if (getScreen()?.backgroundBattle) {
      const id = host.setTimeout(() => loop(performance.now()), retry ? 0 : BACKGROUND_INTERVAL_MS);
      cancelScheduled = () => host.clearTimeout(id);
    }
  }

  function loop(now) {
    cancelScheduled = undefined;
    const screen = getScreen();
    try {
      if (document.hidden || catchingUp) {
        catchingUp = !catchUpBattle(screen, now);
        if (!document.hidden && !catchingUp) screen?.frame?.(0);
      } else if (now - last >= 1000 / (screen?.fps ?? 30) - 2) {
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        screen?.frame?.(dt);
      }
    } catch (err) {
      console.error(err);
    }
    schedule(catchingUp);
  }

  document.addEventListener('visibilitychange', () => {
    cancelScheduled?.();
    cancelScheduled = undefined;
    catchingUp = true;
    schedule();
  });
  schedule();
}
