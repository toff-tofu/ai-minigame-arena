# Relay

Draft a little horned vessel, teach its mind to fight, then send it into a closing ring against other players' vessels. You never control the vessel directly. You shape what its mind learns in training, and in a fight you call out strategy cards that it obeys only as well as it has practiced them.

## Run it

You need Node.js 18 or newer. There is nothing to install.

```sh
npm start
```

Open http://localhost:4173. To fight a friend on the same network, have them open your machine's address on port 4173. To change the port, set `PORT`.

## How it plays

**Draft.** Pick a weapon, a spell and a cloak, all shown as tarot cards, then dress the vessel: animal (lamb, fox, cat, hare, owl, frog, bat), horns, ears, eyes, mark, fur and cloak dye. Every vessel has eight hearts. Locked cards show the level that unlocks them.

- **Vessel slots.** Create and switch vessels above the pedestal. Each slot automatically saves its look, equipment, mind, playbook and training progress. XP, unlocks and ladder standing are shared.
- Weapons: the **sword** cuts three times and the third cut shoves. The **hammer** swings twice and cracks the ground. The **dagger** stabs four times, darting forward. The **scythe** reaps twice, and the second reap spins all the way around. The **spear** thrusts three times from far away, but only straight ahead.
- Spells: **Blast** fires a long beam. **Bloom** marks the ground and thorns erupt. **Wall** raises stone that blocks steps, cuts and beams. **Dash** is an untouchable ram. **Seekers** looses three wisps that curve after the foe. **Grasp** drags whoever it catches to your feet. **Mend** heals, if nothing interrupts it.
- Cloaks: **Moth** rolls farther. **Thorn** cuts back. **Ember** refills spirit faster. **Bell** is hard to shove. **Raven** gets spirit back from every dodge. **Bone** blunts hits but walks slower. **Tide** mends slowly when unhurt. **Star** makes spells cheaper. **Ash** shrugs off the closing dark.

**Progress.** Training rounds, practice fights and online fights earn XP, and winning earns more. Each level unlocks weapons, spells, cloaks, animals, cosmetics or arenas. The path of unlocks sits at the bottom of the Look panel, and your level shows by your name in the top bar.

**Train.** A fresh mind knows nothing. Press **Start training** and it begins to experiment: each round it tries dozens of slightly different copies of itself against sparring partners, and the copies that earn more praise pull the mind toward them.

- **Goals and praise.** One-click goals (Brawl, Close in, Run, Kite, Duel, Hold ground), then fine-tune grouped sliders. Weapon hits and spell hits are separate, so you can switch either off. A ribbon shows what the mind chases most.
- **Strict rules.** Hard limits the mind can never break, in training or fights: never swing, swing only in reach, cast only on target, roll only to dodge, lock on the foe, never back off, never close in, stay by the marker, never enter the dark.
- **Playbook.** Up to four strategy cards, each with its own goals, rules and output head in the network. A card's marker can go to a spot you pick, where the vessel stands, the center, behind the foe, or the dark behind the foe.
- **Advice.** When the mind struggles, a note suggests a one-click fix.
- **Views.** A learning curve (score, plus damage dealt and taken), the live network, a reflex grid you can edit by dragging, Option-scrolling or the arrow keys, and card drills that check obedience.

**Fight.** One life each, a ring of darkness that starts closing at 30 seconds, and a 120-second limit with sudden death on a tie.

- **The gate** queues you for a **duel** or a **pair fight** (two against two). With automatic queueing on, Relay looks for a fight whenever it is open. When one starts, a banner lets you jump in and call cards.
- **Parties.** Start a party and share its code so a friend can fight beside you.
- **Ladder.** Rated fights move an Elo rating with tiers from Ash to Eclipse. Your record, win rate, knockouts, damage per fight and recent fights sit beside the top 25.
- **Practice and friendly duels.** Six house rivals and unrated invite codes. Pick an unlocked arena for practice and training: Moss grove, Bone crypt, Frost hollow, Ember shrine or Witch bog.
- Press **1** to **4** to call a card and **0** to fight as usual. Cards with a picked spot wait for a click on the ground.

## How it works

- `public/js/sim/` is the game itself, plain JavaScript with no DOM. It covers the fixed 60 Hz fight simulation, the mind (a small neural network with per-card output heads and a reflex grid), scripted partners, the reward shaping and the deathmatch rules. The same files run in the page, in Web Workers and on the server.
- Training uses evolution strategies. Experiments come in mirrored pairs and share bouts, so each comparison is fair. They are ranked per bout, and the mind is updated with Adam. The work is split across a pool of Web Workers, so it runs many times faster than real time.
- `public/js/render/` draws everything procedurally on a 2D canvas: the 3/4 camera, depth-sorted vessels and props, ink splatters that stay on the floor, hitstop, trauma-based screen shake and particles.
- `server/` serves the game, runs matchmaking (duels, pair fights, parties) and referees online fights with a small built-in WebSocket implementation. It runs every mind and streams state to the players, who only send card calls and marker spots. Ratings live in `server/data/ladder.json`; set `RELAY_DATA` to keep them elsewhere.
- The mind sees 52 senses, including the foe's aim, reach, spirit and stagger, its own last steps, the ring's progress, and allies and a second foe in pair fights. It has two hidden layers of 32 and 24.
- `npm test` checks determinism, learning, strict rules, card markers, cloaks, one-on-one and two-on-two matches, and real online duels and party fights.
- `npm run pretrain` retrains the house rivals in `public/rivals/`.

Saves live in your browser's local storage and can be backed up by signing in.

## Enable Google sign-in

Set `APP_ORIGIN` to the game's public HTTPS origin and set `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET` on the game service. The previous Google web application
client can be reused if its authorized redirect URI matches
`APP_ORIGIN` followed by `/auth/google/callback`. For local testing, set the
origin to the exact loopback URL you open and register its callback separately.

Google sign-in gives each account its own Relay ladder profile. These profiles
are stored with the rest of the ladder in `RELAY_DATA`. Vessel and training progress
is saved locally and backed up to `RELAY_DATA/progress` while signed in. A browser
without a local save restores the account backup. If both saves exist and have
diverged, Relay keeps both and pauses backups in that browser. Use a persistent
volume for `RELAY_DATA` on Railway. Earlier minigame accounts and replays used a
separate database.
