// The first script on the page. Somebody who has never played gets the opening
// (a fight, one lesson and a rematch), then the game. Everyone else gets the
// game at once.

import { isNewcomer } from './newcomer.js';

const newcomer = await isNewcomer();
if (newcomer) {
  try { await (await import('./ui/opening.js')).playOpening(newcomer); }
  catch (err) { console.error('The opening could not run.', err); }
}
await import('./main.js');
