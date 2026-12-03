import { DT } from './sim/constants.js';

const BATTLE_STEP_MS = DT * 1000;
const BACKGROUND_INTERVAL_MS = 250;
const CATCH_UP_BUDGET_MS = 8;

export function startScreenLoop(getScreen, host = globalThis, getBattleScreens = () => [getScreen()]) {
  const { document, performance } = host;
  const started = performance.now();
  let lastFrame = started;
  let redraw = false;
  let cancelScheduled;

  function advanceBattle(screen, now, visible) {
    if (!screen?.backgroundBattle) {
      if (screen) screen.battleTime = now;
      return true;
    }
    screen.battleTime ??= started;
    const deadline = performance.now() + CATCH_UP_BUDGET_MS;
    const present = visible && now - screen.battleTime < BACKGROUND_INTERVAL_MS;
    while (screen.backgroundBattle && screen.battleTime + BATTLE_STEP_MS <= now) {
      screen.battleTime += BATTLE_STEP_MS;
      screen.stepBattle(DT, present, screen.battleTime);
      if (performance.now() >= deadline) return false;
    }
    return true;
  }

  function schedule(retry = false) {
    if (!document.hidden) {
      const id = host.requestAnimationFrame(loop);
      cancelScheduled = () => host.cancelAnimationFrame(id);
    } else if (getBattleScreens().some((screen) => screen?.backgroundBattle)) {
      const id = host.setTimeout(() => loop(performance.now()), retry ? 0 : BACKGROUND_INTERVAL_MS);
      cancelScheduled = () => host.clearTimeout(id);
    }
  }

  function loop(now) {
    cancelScheduled = undefined;
    const screen = getScreen();
    let retry = false;
    try {
      for (const battle of getBattleScreens()) {
        const caughtUp = advanceBattle(battle, now, !document.hidden && battle === screen);
        retry ||= !caughtUp;
      }
      if (!document.hidden && (redraw || now - lastFrame >= 1000 / (screen?.fps ?? 30) - 2)) {
        const dt = redraw ? 0 : Math.min(0.1, (now - lastFrame) / 1000);
        redraw = false;
        lastFrame = now;
        screen?.frame?.(dt);
      }
    } catch (err) {
      console.error(err);
    }
    schedule(retry);
  }

  document.addEventListener('visibilitychange', () => {
    cancelScheduled?.();
    cancelScheduled = undefined;
    redraw = true;
    schedule();
  });
  schedule();
}
