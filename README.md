# Relay

Draft a little horned vessel, teach its mind to fight, then send it into a closing ring against other players' vessels. You never control the vessel directly. You shape what its mind learns in training, and in a fight you call out strategy cards that it obeys only as well as it has practiced them.

## Run it

You need Node.js 18 or newer. There is nothing to install.

```sh
npm start
```

Open http://localhost:4173. To fight a friend on the same network, have them open your machine's address on port 4173. To change the port, set `PORT`.

## How it plays

**Draft.** Pick a weapon, a spell and a cloak, all shown as tarot cards, and dress the vessel. Every vessel has five hearts.

- Weapons: the **sword** cuts three times and the third cut shoves. The **hammer** swings twice, and its second swing cracks the ground. The **dagger** stabs four times and darts forward with each stab.
- Spells: **Blast** charges, then fires a long beam. **Bloom** marks the ground, and thorns erupt there a moment later. **Wall** raises stone that blocks steps, cuts and beams. **Dash** is an untouchable ram.
- Cloaks: **Moth** rolls farther. **Thorn** cuts back anyone who cuts it. **Ember** refills spirit faster. **Bell** is hard to shove.

**Train.** A fresh mind knows nothing. It spins, wanders into the dark and swings at air. Press **Start training** and it begins to experiment. Each round it tries dozens of slightly different copies of itself against your chosen sparring partners. Copies that earn more praise pull the mind toward them. The live sandbox always shows the current mind, so you can watch it learn to walk, aim, close in, swing, roll through attacks and use its spell.

You shape what it learns:

- **Sparring partners.** The straw dummy, a wanderer, a sword brawler, a beam-casting hexer, a mirror of its own mind, echoes of its past self, and rivals you have fought.
- **What earns praise.** Sliders for landing hits, avoiding hits, facing the foe, closing in, keeping distance, dodging, spell hits, staying inside the ring, holding the center, winning and careful swings.
- **Playbook.** Up to four strategy cards. Each card is its own set of praise, and each gets its own output head in the network, so learning a card never overwrites the vessel's usual habits. Mark a card **Needs a place** and you choose a spot on the ground when you call it. In training, markers appear at random spots so the mind learns to follow any place you pick. "Hold here" keeps the vessel near the spot. "Drive there" pushes the foe toward it, for example into the closing dark.
- **How it learns.** Curiosity sets how different each experiment is. Learning pace sets how far each round moves the mind. You can also set experiments per round, bouts per experiment, bout length, and whether to practice with the closing ring.
- **Mind and Reflexes.** The Mind view shows the live network firing during the sandbox bout. The Reflexes grid wires each sense straight to each action; drag a cell to change its weight by hand.
- **Card drills.** Every dozen rounds the mind fights a few bouts holding each card. This tab compares its behavior with its usual self, so you can see which cards it actually obeys.
- **Echoes.** Save a frozen copy of the mind, spar against it, or bring it back if training goes somewhere you don't like.

**Fight.** Both vessels enter with the minds they have now. Each gets one life. The ring of darkness starts closing after 20 seconds and burns anyone outside it. Time runs out at 90 seconds. If health is tied, the ring collapses completely for sudden death.

During the fight, press **1** to **4** or click a card to call it, and press **0** to let the vessel fight its usual way. For a card that needs a place, click the ground to plant its marker. If you press the card's key while pointing at the ring, the marker goes under the cursor. Click the ground again to move it. Esc cancels.

You can play in three ways:

- **Find an opponent** matches you with anyone else who is waiting.
- **Invite a friend** gives you a four-letter code for a friend to join with.
- **Practice against a rival** fights one of four house rivals on your own device. Rivals call their own cards too.

## How it works

- `public/js/sim/` is the game itself, plain JavaScript with no DOM. It covers the fixed 60 Hz fight simulation, the mind (a small neural network with per-card output heads and a reflex grid), scripted partners, the reward shaping and the deathmatch rules. The same files run in the page, in Web Workers and on the server.
- Training uses evolution strategies. Experiments come in mirrored pairs and share bouts, so each comparison is fair. They are ranked per bout, and the mind is updated with Adam. The work is split across a pool of Web Workers, so it runs many times faster than real time.
- `public/js/render/` draws everything procedurally on a 2D canvas: the 3/4 camera, depth-sorted vessels and props, ink splatters that stay on the floor, hitstop, trauma-based screen shake and particles.
- `server/` serves the game and referees online fights. It uses a small built-in WebSocket implementation, so it needs no dependencies. The server runs both minds and streams state to both players. Players only send card calls and marker spots.
- `npm test` checks determinism, learning progress, a full deathmatch and a real two-player online match.
- `npm run pretrain` retrains the house rivals in `public/rivals/`.

Saves live in your browser's local storage.
