import { $ } from './widgets.js';

export function bindAutoCards(app, fight, delve) {
  const checkbox = $('#opt-autoplay');
  const sync = () => {
    checkbox.checked = app.state.settings.autoPlay !== false;
    fight.syncAutoPlay();
    delve.syncAutoPlay();
  };
  const set = (on) => {
    app.state.settings.autoPlay = on;
    sync();
    app.save();
  };
  const toggle = () => set(app.state.settings.autoPlay === false);
  checkbox.addEventListener('change', () => set(checkbox.checked));
  $('#autoplay-toggle').addEventListener('click', toggle);
  $('#dv-auto').addEventListener('click', toggle);
  sync();
}
