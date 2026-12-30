# Skirry

Draft a little horned vessel, teach its mind to fight, then send it into a closing ring against other players' vessels. In those fights you call strategy cards that it obeys as well as it has practiced them. You can also take direct control to spar against the mind you trained.

## Run it

You need Node.js 22.13 or newer. There is nothing to install.

```sh
npm start
```

Open http://localhost:4173. To fight a friend on the same network, have them open your machine's address on port 4173. To change the port, set `PORT`.

## How it plays

**The opening.** Someone who has never played on this device, and is not signed in, starts with a fight. Wick, a half-trained fox, loses to Bramble because it never uses its dagger. The player praises dagger hits, Wick practices for a few seconds, and it wins the rematch. The player names it and keeps it, and only then is asked to sign in. **Skip intro** goes straight to Draft. Players with a save on the device or a signed-in account never see it.

**Draft.** Pick a weapon, a spell and a cloak, all shown as tarot cards, then dress the vessel: animal (lamb, fox, cat, hare, owl, frog, bat), horns, ears, eyes, mark, fur and cloak dye. Every vessel has eight hearts. Locked cards show the level that unlocks them.

- **Vessel slots.** Create and switch vessels above the pedestal. Each slot automatically saves its look, equipment, mind, playbook and training progress. XP, unlocks and ladder standing are shared.
- Weapons: the **sword** cuts three times and the third cut shoves. The **hammer** swings twice and cracks the ground. The **dagger** stabs four times, darting forward. The **scythe** reaps twice, and the second reap spins all the way around. The **spear** thrusts three times from far away, but only straight ahead.
- Higher-level weapons (levels 13 to 49) each have a mechanic of their own: the **flail** only crushes with the ball at the end of its chain; **sickles** open bleeding wounds that the fourth cut tears open; the **whip** steals spirit and yanks the foe in; the **longbow** looses arrows that hit harder the farther they fly; the **chakram** cuts going out and coming back and cannot swing until caught; the **lantern** spills witchfire that burns whoever stands in it; the **rapier** builds a flourish with clean hits that breaks when struck or when it misses; the **anchor** chains a foe to the ground where it was struck; the **mirror blade** leaves reflections that cut again a moment later; and the **eclipse maul** opens a void that drags foes in, then implodes.
- Deep weapons (levels 52 to 88): the **cleaver** cuts every foe in its arc and hits harder for each extra one; the **harpoon** hooks a foe on a rope and reels them in on the next throw; the **censer** leaves incense that slows foes and mends allies; the **sling** lobs stones onto a yellow mark for your team or a red mark for foes; the **temple gong** throws foes far and makes them crash into pillars, walls and trees; the **storm lance** arcs lightning to nearby foes; **venom fangs** stack venom that slows and softens the foe; the **crescent glaive** sends a widening crescent through everyone ahead; the **coffin lid** blunts blows from the front while it swings; and the **kusarigama** whirls its chain around itself.
- Spells: **Blast** fires a long beam. **Bloom** marks the ground and thorns erupt. **Wall** raises stone that blocks steps, cuts and beams. **Dash** is an untouchable ram. **Seekers** (level 24) looses three wisps that curve after the foe. **Grasp** drags whoever it catches to your feet. **Mend** heals a lot, and heals every ally close by, if nothing interrupts it.
- Higher-level spells (levels 15 to 50): **Rime** slows, and freezes anyone already slowed. **Swap** trades places with the foe ahead. **Totem** plants a turret that foes can trample. **Hush** silences and steals spirit. **Gravity well** drags foes in, then collapses. **Rewind** snaps back to where it was cast and returns half the health lost since. **Ricochet** bounces off walls and the ring edge, growing with each bounce. **Leech** drinks from a tethered foe until distance or a wall snaps it. **Thorn cage** rings the foe in thorns that cut anyone crossing them. **Blood pact** pays health to empower and drink from the next four weapon hits.
- Deep spells (levels 54 to 86): **Blink** steps ahead and leaves an afterimage that bursts; **Meteor** drops a burning stone after a long red warning; **Soul link** passes half of the caster's hurt on to a linked foe; **Ward** draws a circle that shields allies and slows foes; **Gale** hurls foes away and turns their shots around.
- Twenty deep cloaks (levels 51 to 90) each bend one rule: **Mirror** reflects a blow, **Hourglass** slows time when hurt, **Wisp** zaps foes, **Plague** sickens foes nearby, **Glass** hits and breaks harder, **Phoenix** rises once, **Vampire** drinks, **Wolf pelt** grows wilder as it bleeds, **Snail shell** hardens when still, **Gambler's** rolls dice on every hit, **Storm** calls lightning, **Ghost** walks through bodies and walls, **Echo** speeds spells, **Lodestone** drags foes in, **Hoarfrost** chills attackers, **Herald's banner** strengthens allies, **Oak** shrugs off slows and staggers, **Candle** burns brighter over time, **Martyr** bursts when it falls, and **Void** pays for spells in health.
- The abyss kit (levels 92 to 199): twenty-three weapons, twenty spells and twenty cloaks, one every level or two. Each has a rule of its own and its own art.
  - Weapons: the **bonesaw** revs while it grinds and jams on stone; the **whalebone gaff** hooks and hauls *you* to whatever it bites; the **ember thurible** leaves live coals that leap between foes and flare; the **war drum** sends shockwaves when struck on the beat; the **thunder trident** sticks in the ground as a lightning rod you can call a bolt down on; the **scorpion tail** stings a mark over walls and its fuse bursts for the hurt taken meanwhile; the **sun glaive** parks and circles a spot (its middle is safe); the **tomb door** is planted as a wall, then kicked to slide and crush; the **moon chain** binds you and a foe on one shortening chain; the **night maul** leaps onto a marked spot; the **hex lantern** hexes foes who stand in its light; the **bone longbow** fans three arrows or, fully drawn, pierces and pins; the **twin moon** throws two crossing blades that eclipse a foe caught by both; the **grave anchor** drags behind you and is heaved around; the **duelist's estoc** guards and ripostes; the **widow sickles** spin webs where they miss; the **briar whip** plants seeds that burst into thorn sprays; the **morningstar** builds momentum and lets its ball roll off; the **prism blade** throws a ray that bounces and splits.
  - Throwers: the **star sling** lobs a star that breaks into a skating cross; **thunder frogs** hop on toward foes, zapping as they land; the **tar pot** sticks to a foe or the ground, bursts and leaves glue; the **ant nest** releases ants that march on the nearest foe.
  - Spells: **Sunbeam** (a steerable channelled beam), **Rootburst** (burrows under walls, then uproots), **Comet** (circles you, then flies), **Moth swarm** (a cloud that follows your aim), **Chain snare** (a tripwire), **Sanctuary** (for three seconds, hurt inside is held back and half comes due later; then nobody who was sheltered can be sheltered again for six seconds), **Glacier** (glare ice nobody can steer on), **Shadow step** (trade places with your walking shadow), **Watchful idol** (shoots any foe who swings or casts near it), **Dead silence** (nobody casts inside, and your weapon hits steal spirit), **Black hole** (swallows shots and spits them back), **Time loop** (a ghost repeats your last two seconds), **Constellation** (three stars lock into a trap), **Blood tie** (health flows to whoever is more hurt), **Bramble trail** (a hedge wherever you walk), **Black oath** (land five hits or pay), **Phase** (walk through stone, then your path cuts), **Starfall** (a marching line of stars), **Tempest** (a whirlwind that spins foes and flings them).
  - Cloaks: **Aurora** (a speed ribbon), **Lich** (spirit soaks hurt), **Blood moon** (a timed moon that empowers everyone), **Tempest** (walking builds static), **Crypt** (a gravestone that keeps it standing), **Sphinx** (springs aside from blows it sees coming), **Tortoise** (a shell on its back), **Seraph** (overflowing spirit becomes a shield), **Shard** (sheds glass caltrops), **Magnet** (flips between shoving and dragging), **Wraith** (fades and is seen where it was), **Gilded** (coins to pocket), **Ironbark** (bark layers), **Beacon** (flares whoever hurts it), **Saint** (a miracle heals a big blow), **Rimeglass** (an ice shell that bursts), **Echo veil** (every spell cast twice), **Warlord** (a war cry that terrifies), **Nocturne** (mended by the dark), **Eclipse** (spirit turns into health once).
- **Level cap.** Levels stop at 199. Accounts saved at level 200 or above restart at level 115 with fresh Quest progress and keep their Draft vessels.
- Cloaks: **Moth** walks faster. **Thorn** cuts back. **Ember** refills spirit faster. **Bell** is hard to shove. **Raven** gets double spirit from its hits. **Bone** blunts hits but walks slower. **Tide** mends slowly when unhurt. **Star** makes spells cheaper. **Ash** shrugs off the closing dark.

**Progress.** Training rounds, practice fights and online fights earn XP, and winning earns more. Training pays once every three rounds. Each level unlocks weapons, spells, cloaks, animals, cosmetics or arenas. The path of unlocks sits at the bottom of the Look panel, and your level shows by your name in the top bar.

**Combat experience.** Your vessel can learn from completed Fights, Delves, and bouts where you fight your own bot. It compares moves from the encounter with short simulations of alternative moves, using the usual or active card's praise settings. When it finds a better move, it makes a small adjustment to that mindset and saves the result to your vessel slot for the next encounter. Wins and losses can both teach it.

**Train.** A fresh mind knows nothing. Press **Start training** and it begins to experiment: each round it tries dozens of slightly different copies of itself against sparring partners, and the copies that earn more praise pull the mind toward them.

- **Your other vessels.** Each of your other vessel slots shows up as a partner marked **Yours**. It spars with the mind it has right now, so training one vessel makes it a tougher partner for the others.
- **Team bouts.** Pick a bout size of 1v1, 3v3, 4v4 or 5v5. In a team bout your mind fights beside copies of itself against a squad of the picked partners, in the training arena you pick (with its traps).
- **Goals and praise.** Use the grouped sliders to set what the mind learns. Weapon hits and spell hits are separate, so you can switch either off. A ribbon shows what the mind chases most.
- **Strict rules.** Hard limits the mind can never break, in training or fights: never swing, swing only in reach, cast only on target, lock on the foe, never back off, never close in, stay by the marker, never enter the dark.
- **Playbook.** Up to four strategy cards, each with its own goals, rules and output head in the network. A card's marker can go to a spot you pick, where the vessel stands, the center, behind the foe, or the dark behind the foe.
- **Cards to train.** Choose **Cycle all** to mix your Playbook cards, including **Usual**, or select one or more cards to train exclusively. Usual is the default card and has its own goals and rules.
- **Advice.** When the mind struggles, a note suggests a one-click fix.
- **Test fights.** The training score comes from short bouts judged by praise, so it can climb while a vessel gets worse at real fights. When you pause training, the vessel plays 80 to 160 test fights as long as real ones, against the house rivals and the partners you picked, and so does the version from before. You see how many each won. If training clearly made it weaker, it goes back to the stronger version by itself, and one button brings the newer one back. If you changed its goals, or its mind was fresh, it only tells you and leaves the choice to you. During long sessions a shorter test runs every 40 rounds.
- **Versions.** Each vessel saves one other version of its mind at half precision: its best one so far, the one from before training, or the one that was set aside. Lessons from real fights, Jolt and Calm can be undone the same way.
- **Views.** A learning curve (score, plus damage dealt and taken), the live network, a reflex grid you can edit by dragging, Option-scrolling or the arrow keys, and card drills that check obedience.

**Fight.** One life each, a ring of darkness that starts closing at 30 seconds, and a 120-second limit with sudden death on a tie.

- **The gate** queues you for a **duel**, a **pair fight** (two against two), a **Squad 3v3**, **4v4** or **5v5**, or a rated **Free-for-All**. Free-for-All starts with at least three players, and invite circles hold up to six. Your Elo changes with the result, and your vessel can learn combat lessons. Select **Friendly Fight** at the gate to share a code for an unrated duel.
- **Squads (3v3, 4v4, 5v5).** Draft three, four or five vessels at the gate from your own vessel slots, with house rivals to fill gaps, then face another player's squad of the same size. Squad fights are rated, and your Elo changes once per fight. Your first pick leads: you call its cards, and **Tab** switches to the others. A vessel you are not commanding calls its own cards. Each of your drafted vessels learns from its part of the fight.
- **Vs. your bot.** Select this at the gate to fight your active vessel with the same weapon, spell, and cloak. Review or rebind the controls before starting. Use **WASD** or **arrow keys** to move, aim with the pointer, click to attack, and hold **Shift** while attacking to cast your spell. With **Auto cards** enabled, your bot chooses among its Playbook cards. Your vessel can learn from these bouts. They award no XP or record changes.
- **Returning to an active run.** You can browse any tab during Quest, Fight or Delve. Finish or leave the active run before starting another combat mode. Open Fight or Delve again to return to the same encounter. Solo encounters catch up from the checkpoint in your browser, and online encounters keep running on the server while you are away. If the encounter has ended, the results show the XP you earned. Training carries on while you are in Draft. It pauses in Quest, Fight and Delve, or when you switch vessels, and picks up when you open Train with that vessel again. Reload the same browser tab to resume training from the latest saved round.
- **Stand-ins.** If nobody turns up within 20 seconds, other players' saved bots close to your rating step in and the fight stays rated. Rating changes shrink each time you meet the same player's bots in a day, and after three meetings house rivals step in instead, unrated.
- **Today.** This tab holds the daily challenge (the same foe, arena and twist for everyone, three tries, one leaderboard), three quests, your flame, the season and your bots' news. Days change at midnight UTC. The flame grows by one each day you finish a fight or clear a Delve room. One missed day costs nothing, and each further one dims it by two.
- **Weekend tournament.** Enter a copy of one bot in the **Today** tab during the week. On Saturday at 20:00 UTC (noon Pacific in winter) the bracket is drawn, best rated first, and the server fights one round an hour. Every match is the best of three, with a draw fought again. A bracket holds up to 32 players' bots, and house rivals fill empty seats. Bouts are unrated, bots call their own cards, and every bout can be watched for seven days. Everyone earns XP for taking part and for each match won, and the champion bot earns a title.
- **While you were away.** When you return, a report lists the challenges your saved bots faced. If you were gone three hours or more, they also spar up to three unrated bouts. Watch any of them, train against the foe, or take revenge once on a bot that beat yours.
- **Titles, scars and rivalries.** Bots earn titles from rated fights, and a scar each time they win with a heart or less left (up to three). Pick a title in the Hall. Players you meet often appear under Rivalries in Standing.
- **Replays and links.** Rated fights and daily challenges can be watched and shared for seven days, and the last seconds saved as a video clip. **Share** in the Party panel makes a link that lets anyone fight a copy of your vessel without an account.
- **Friends.** Signed-in players can add each other by username from the Friends button in the header, on any screen. Once both agree, each sees the other's level, rating, record, bots, flame, Delve and Quest progress, whether they are on, and their rated fights from the last seven days to watch. Vessel slot names stay private. A declined request does not come back, and the player who sent it is not told.
- **Seasons.** From January 2027 each month (UTC) is a season. At its end every rating moves halfway back to 1000. Five rated fights earn the season's cloak dye, and the top three earn a champion's title.
- **Parties.** Start a party and share its code so a friend can fight beside you.
- **Ladder.** Rated fights move an Elo rating with tiers from Ash to Abyss (Ash, Wick, Candle, Lantern, Pyre, Eclipse, Starfall, Abyss). Your record, win rate, knockouts, damage per fight and recent fights sit beside the top 25.
- **Even ties.** Fighters act one after another inside each 1/60 s step, and each step tosses a coin for the order, so neither seat has an edge. The toss comes from the fight's seed, so a fight can be repeated exactly.
- **Ranked.** Matchmaking starts close (within 100 rating) and widens slowly. A loss costs 80% of what the same win would earn. Rated fights pay 90 XP, 250 for a win, plus 30 for each win in a current streak (up to five).
- **Bots.** Usernames are unique, ignoring capitals, spaces, hyphens and underscores. Until a player picks one they go by a stand-in such as Mossy Otter 482 (`server/usernames.js`), and Fight or Delve asks for a name once. Each vessel slot is a bot with its own name, shown with your username under it, and its own Elo that moves in every rated fight it takes part in (including squad picks).
- **Arenas.** Every queued fight takes place in a random clearing, and each has its own outline and hazards: the Moss grove is a five-lobed ring of standing stones with brambles and thorn traps, the Bone crypt a square hall of columns with spike plates, Frost hollow a long frozen pond with falling icicles and slush, the Ember shrine a hexagon with flame vents, and the Witch bog a three-lobed mire with mud and bursting bubbles. Traps warn in red before they fire, and minds sense the warning. Pillars block bodies, shots and swings.
- **Hall of bots.** After two rated fights a bot is saved to the hall, and its copy is refreshed after each later rated fight. Other players can duel each saved bot once a day (reset at midnight UTC). Those duels are rated: the challenger's Elo and the bot's Elo move, and the owner's own Elo moves at half weight. You cannot duel your own bots.
- **Practice.** Fight one of six house rivals, listed from easiest to hardest, or pick one of your other vessels to have its mind fight your active one. Pick an unlocked arena for practice and training from Moss grove, Bone crypt, Frost hollow, Ember shrine and Witch bog.
- Press **1** to **4** to call a card and **0** to fight as usual. Cards with a picked spot wait for a click on the ground.

**Delve.** Gather up to six vessels on the summoning circle. In **Solo Delve**, descend alone or share the circle's code with friends. Everyone in an invite circle presses **Ready** before the run begins. In **Online Delve**, search for players who chose the same dungeon. The first match opens a 10-second window for more players to join. If nobody matches within 60 seconds, a solo run begins. Each player can bring up to two of their trained bots, and players and bots share the six seats. As in fights, the minds do the fighting and you call cards for your own vessel. After each room the party picks between two doors: a safer one, and a riskier one whose room pays double or triple XP. A party goes with the most votes, and takes the safer door on a tie or when nobody picks in ten seconds. The first win over each boss earns a hat: a tiny copy of that boss for any of your vessels to wear, chosen in Draft.

**The daily delve** is the same dungeon, rooms, doors and boss for everyone until midnight UTC, with three tries and a leaderboard. It is always as hard as the Ossuary and needs no unlocking. Each cleared room scores 100, a riskier one 200, the boss up to 1,000 for damage, and a win 2,000 plus a point for each second under ten minutes of fighting. It runs on the server, so scores cannot be made up in the page. A win opens no dungeon.

**Be the boss.** In an invite circle, one player can be one of the dungeon's two bosses. The rest go straight to the boss room. The boss walks with WASD, the arrow keys or a drag, aims at the vessel nearest the pointer, and attacks with buttons or number keys, with the same windups and cooldowns as ever. If its player stops for five seconds, it fights on its own. The winning side gets 400 XP and the losing side 150, before the usual multiplier. These fights open no dungeons and earn no hats.

- Five dungeons open one at a time: the Hollow Grove, the Ossuary, Rime Hollow, the Cinder Shrine and the Drowned Mire. Beating one opens the next. Saves from before this rule keep the dungeon they last chose, and every one before it. Anyone can join a friend's party in a dungeon the leader has opened. A win there pays XP as usual, but it only opens the next dungeon for players who had already opened that one. Each dungeon has six monsters and two bosses, 30 monsters and 10 bosses in all, every one with its own art and attacks.
- Every dungeon has a strange side that opens when you beat it, listed under **Strange sides** in the lobby. The same two rules bend every room of the run, the boss's too, on top of the doors. The Towering Grove shrinks your party and doubles the monsters. The Silent Ossuary allows no spells, and fallen monsters split in two. The Giants' Hollow has half the monsters, all huge, and every hit sends its target flying. The Powder Shrine has exploding monsters and falling stars. The Mixed-Up Mire has monsters from other dungeons, and everyone hits twice as hard. They pay about one and a half times as much as the original, with a full boss payout of their own for the first win. Doors that would repeat a rule stay away. They are data in `public/js/sim/delve-sides.js`.
- Each deeper dungeon is a step harder and pays more: 1x, 1.8x, 2.7x, 3.8x and 5x the XP of the Hollow Grove. The doors show the multiplier, and the panel under them shows XP for each room, XP for beating the boss and how hard the monsters are.
- Each room pays more than the one before: 52 XP for the first room of the Hollow Grove, 104 for the second, and so on. The boss pays the most: the full amount the first time you beat a dungeon, and a quarter of it after that. You keep the XP for cleared rooms if the party falls, but leaving early pays nothing.
- A run is 8 to 10 rooms, then a larger boss room. Monsters summon in on red circles, some rooms send a second wave, and the far door opens once every monster is dead. Rooms have spike plates, flame vents, spinning blades, rune circles, falling icicles, pools and brambles. Traps hurt monsters too. Urns break and sometimes drop a heart.
- Each room has a timer. When it runs out, the candles gutter and the dark closes in from the walls.
- Bosses arrive with a title card and a boss bar, fight in three phases, and call adds when a new phase starts.
- Hits from thrown weapons and bows barely shove or stagger a vessel that is far away, so a thrower cannot pin it at range.
- There is no dodging, here or in the ring. Red marks on the floor show where a hit will land, and minds sense them as danger.
- A lone vessel meets fewer and softer monsters than a party does, and bigger parties meet more of them.
- There are 38 kinds of door, and each makes a different room: 15 safer ones (a room of sleeping monsters, a cellar full of urns, a floor with no traps), 21 riskier ones that pay double (monsters that explode or split in two when they fall, falling stars, one huge champion, a crowd lost from another dungeon) and two that pay triple (the dungeon's other boss, or the Devil's Bargain). The Strange Door hides one of the others. No door comes up twice in a run unless a room rules out the rest. They are data in `public/js/sim/delve-doors.js`.
- Every room comes with one boon for the party and one for the monsters. A boon only comes up where it can do something.
- Clearing a room heals 45 health, and the party heals fully before the boss. Fallen vessels get back up in the next room with half their health. A run is lost only when the whole party is down at once.

**Quest.** Explore thirteen connected regions in a shared online world about ten times the area of the original Tidelands. Trade roads link its 145 camps, 54 walled strongholds and 53 boss sites. Pick up to five of your Draft vessels and launch from the Quest tab. Lantern Landing is the first departure camp. Walk into other camps to unlock them, then choose any discovered camp on the Quest chart on your next departure.

- Use **WASD** or the **arrow keys** to steer the squad circle. It passes over rocks and pools. Follow gates and openings through walls. Vessels walk around obstacles, handle combat, and regroup after a fight.
- Press **M** for the atlas. Drag to pan, and scroll or pinch to zoom in on camps, boss sites, strongholds and Tidestones. You can also pan with the arrow keys and zoom with **+** and **−**.
- Press **L** for **Squad & cards**. Choose a deployed bot to call one of its strategy cards. At a camp, you can also swap which Draft vessels travel with you. Each bot brings its gear from Draft.
- Press **Enter** to chat with everyone in the world. What a squad says also appears above its circle.
- Press **F** to raise blades. A squad with raised blades fights every other squad it meets, and they fight back. Blades stay raised for ten seconds after the last blow traded. Nobody can be hurt inside a camp.
- The goals panel gives compass bearings for nearby sites. Each frontier subarea has five camps, two lair bosses, two walled strongholds with commanders and garrisons, and four Tidestones. Every area has its own field wildlife, with familiar creatures occasionally appearing in frontier encounters. Hold the squad circle on a Tidestone for about 2½ seconds to fully heal standing vessels and earn 60 XP on its first attunement.
- Every few minutes the Tide Host lands at a raid ground. Squads that hold the ground through four waves and the boss share a large XP reward.
- Press **E** or click the interaction when it appears. Escort the Lantern Barge along either route to open a ferry between its docks. Follow the green lanterns near the Drowned Abbey to find the sluice and open a second shortcut. Both passages save with your Quest discoveries.
- At the Webbed Hall, free the scouts to open a side passage into the yard, or cut the winch to stop reinforcements. Entering through the main gate also works.
- Four clearings in Alderwood have roaming packs and two minibosses apiece. The atlas marks these clearings. Your vessels recover slowly in the field, lose their passive recovery in dangerous encounters, and recover faster at camps.
- Quest sends XP and Draft training rewards every few seconds and when you leave. If the whole squad falls, it respawns at its nearest discovered camp and keeps the XP it earned. Camp discoveries and completed Tidestone attunements save automatically to your account, or to your browser's guest identity. Reloading or closing the tab gives you a short window to reconnect live, then saves your squad and field goals so you can resume later. Use **Leave world** to end the run and reset field goals for your next departure.

## How it works

- `public/js/sim/` is the game itself, plain JavaScript with no DOM. It covers the fixed 60 Hz fight simulation, the mind (a neural network of a chosen shape with per-card output heads and a reflex grid), scripted partners, the reward shaping and the deathmatch rules. The same files run in the page, in Web Workers and on the server.
- Training uses evolution strategies. Experiments come in mirrored pairs and share bouts, so each comparison is fair. They are ranked per bout, and the mind is updated with Adam. The work is split across a pool of Web Workers, so it runs many times faster than real time. Each worker takes a small piece at a time, so all of them stay busy to the end of a round. `public/js/sim/kernel.js` runs the network's sums in WebAssembly during training and test fights, with results identical to the plain loop in `brain.js`.
- `public/js/start.js` runs first and picks between the opening and the game. `public/js/ui/opening.js` plays the opening, and `public/js/sim/first-lesson.js` is its lesson: real training that may only change the reflexes for swinging. `node tools/pretrain-newcomer.js` raises the half-trained vessel again. Run it if senses, actions or fight rules change, then run the tests, which check that it loses, learns and wins.
- `public/js/sim/bestiary.js` lists every dungeon, monster and boss as data built from shared attack primitives. `monsters.js` runs them (movement, attacks, projectiles, marked strikes, shockwaves, beams, pools, traps) through a hook in the fight simulation. `dungeon.js` plans and runs a whole descent, and `delve-doors.js` holds the doors between rooms. `server/delve.js` hosts parties of up to six.
- `public/js/sim/quest-encounters.js` defines the frontier creatures, attack kits and site locations. `public/js/sim/quest-sites.js` places strongholds, tidestones and raid grounds. `public/js/sim/quest.js` runs raids, hunts and squad-against-squad fights on the same fight engine.
- `server/quest.js` hosts one shared Tidelands world per running server. Nearby enemies wake as players approach, and players receive updates about the part of the world around them. Run a single Quest server instance for everyone to share a world.
- `public/js/sim/arcana.js` runs what the higher-level weapons and spells leave in the world (arrows, ring blades, witchfire, echoes, voids, totems, wells, cages, tethers) and the conditions they cause (slowed, rooted, silenced, bleeding, chained). `public/js/render/arcana-art.js` draws them.
- `public/js/sim/field.js` holds each arena's outline (as a distance measure, so the closing ring follows the shape), its pillars and its beat traps. `public/js/sim/cloaks.js` runs the deep cloaks.
- `public/js/render/terrain.js` paints the ground: fractal noise lit as a height field, domain-warped patches of material and Voronoi stones, flagstones and cobbles, with grass, leaves, cinders and snow sparkle stroked on top. Arenas and dungeon rooms both use it.
- `public/js/render/` draws everything procedurally on a 2D canvas: the 3/4 camera, depth-sorted vessels and props, ink splatters that stay on the floor, hitstop, trauma-based screen shake and particles.
- `public/js/sim/today.js` holds the rules for the daily challenge, quests, flame, titles and seasons. `server/journal.js` applies them and keeps each player's journal inside their ladder profile. `server/bout-worker.js` runs away bouts and tournament bouts on a separate thread.
- `server/friends.js` keeps who each player has added inside their journal, and answers `/api/friends`. Two players are friends when each has added the other. It also copies a few counts (level, rounds, dungeons beaten) from each save as it loads or syncs, so a friend's page never has to read the whole save. `public/js/ui/friends.js` is the window.
- `public/js/sim/tourney.js` holds the tournament's calendar, bracket and prizes, and `server/tourney.js` runs it. The bracket and the entered bots are saved with the ladder profiles, under ids that start with `tourney-`, so they need no database change. The bracket is saved after every bout. A server that slept or restarted carries on from there and fights any rounds it missed, so on Render's free plan the results can come late but are never lost.
- `server/replays.js` records the snapshots sent to players, so replays look the same in every browser. `public/play.html` plays them and hosts friend duels without an account.
- `server/assets.js` sends the files in `public/`, compressed. Pages load their code from `/v/<version>/`, where the version is a hash of every public file, so browsers keep the code until the next push changes it. New files need no setup. Refer to them by relative address, or through `import.meta.url` in a module.
- `server/` serves the game, runs matchmaking (duels, pair fights, parties) and referees online fights with a small built-in WebSocket implementation. It runs every mind and streams state to the players, who only send card calls and marker spots.
- The mind sees 84 senses, including the foe's aim, reach, spirit and stagger, its own last steps, the ring's progress, allies and a second foe in team fights, and (new) projectile prediction: for each incoming shot, when it will pass and how close, which way is out of its path, whether it stands in a red mark and how soon it lands, where to aim to lead the foe, the foe's windup progress, packs, room walls and hearts. It drives 18 actions: the original turn, step, strafe, swing and cast, plus higher-level moves it can blend in (lock on, lead aim, sidestep shots, leave marks, circle, spacing, safe ground, to marker, regroup, grab heart, pick weakest, stand firm). None of them is a dodge: there are no invulnerable moves.
- `public/js/sim/brain.js` builds six network shapes in three sizes (about 11,000 to 91,000 weights). Every shape ends in the same per-card heads and reflex grid, and each shape and size has its own weight count, so a saved mind's shape is known from its length. Minds saved before shapes existed (52 senses, 6 actions) grow into a Large funnel on load and act exactly as they did; the new senses and actions start silent.
- `public/js/sim/drills.js` builds training rooms from real dungeon rooms: a monster den, a trap gauntlet with shooting monsters, and a weakened boss.
- `npm test` checks determinism, learning, strict rules, card markers, cloaks, one-on-one and two-on-two matches, and real online duels and party fights.
- `npm run pretrain` retrains the house rivals in `public/rivals/`.

Saves live in your browser's local storage and sync across devices when you sign in.

## Enable Google sign-in

Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the game service. On Render,
the server uses the service's `onrender.com` address automatically. Add that
address followed by `/auth/google/callback`, such as
`https://skirry.onrender.com/auth/google/callback`, to the Google web
application's authorized redirect URIs.

For a custom domain or another host, set `APP_ORIGIN` to the game's public HTTPS
origin and register that origin's callback. For local testing, use the exact
loopback URL you open as `APP_ORIGIN` and register its callback separately.

Google sign-in gives each account its own ladder profile. Vessel and training
progress is saved locally and synced to the server while signed in. Open
Skirry with the same account on another device to pick up your synced progress.
While you play, each change is kept on your device at once and uploaded at most
every two minutes, and again when you leave the page. The server then sends
Supabase only the part of the save that changed.
An open Draft tab also checks for newer account progress when you return to it.
The Account tab shows sync status and has a **Sync now** button.
If the device and account saves have diverged, choose which copy to keep in the
save dialog. Earlier minigame accounts and replays used a separate database.

The level 40 grant applies once to accounts with an existing save, ladder
profile, or Google session at rollout. It preserves any XP beyond the start of
level 40.

## Deploy to Render

`render.yaml` describes one free web service. In the Render Dashboard, choose
**New > Blueprint**, connect this repository and fill in the values it asks for:

- `SKIRRY_DATABASE_URL`: the Supabase **Session pooler** connection string (port
  5432). Render has no outbound IPv6, so Supabase's direct
  `db.<project>.supabase.co` address does not work there.
- `SKIRRY_OWNER_EMAIL`: the Google email that may open the player counts. Separate
  several with commas. Leave it empty to keep the page closed to everyone.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: keep the existing secret. It also
  signs the players' sessions.

Set `region` in `render.yaml` to the one closest to the Supabase project before
the first deploy, because Render cannot change it afterwards.

The free service sleeps after 15 minutes without a request or a message from a
player and takes about a minute to wake. Fights, Delve runs and matchmaking live
in memory, so they end if it restarts. Its disk is temporary, so the server
refuses to start on Render without `SKIRRY_DATABASE_URL`. Run a single instance.

## Player counts

`/stats` shows the game's owner how many people play, how far new players get,
which modes they pick and which dungeons they reach. Set `SKIRRY_OWNER_EMAIL`, then
log out and sign in again with that Google account. Draft > Account then links to
the page. Everyone else is refused the numbers.

`public/js/counts.js` reports what happened, without saying who it was, and
`server/counts.js` keeps one set of totals for each day. Players are told apart
only by a note in their own browser, so somebody on two devices counts twice. In
Supabase the totals are `meta` rows in `skirry.records` with ids like
`counts:2027-01-01`. They need no migration.

## Persistent data

Production uses the `SKIRRY_DATABASE_URL` Supabase Postgres connection for
account saves, usernames, profiles, Elo, match history, the Hall of Bots, and
rollout metadata. The Render service handles Google sign-in, WebSockets,
matchmaking, active fights and Delve.

Signed-in players' browsers also keep a copy of their username. If the server
ever has no username for that account, the page restores it automatically.

Supabase holds the only server copy of this data. Free Supabase projects have no
automatic backups and pause after about a week without activity, so export
`skirry.records` from time to time.

Replays and friend links use a separate table, `skirry.extras`. The server creates
it at startup from `supabase/migrations/20261224200000_replays_and_friend_links.sql`.
If its database user may not create tables, it logs a warning and the game runs
without them until you run that file in Supabase. Replays are deleted after seven
days, and only the newest 500 are kept.

Local development without `SKIRRY_DATABASE_URL` uses SQLite and files in
`server/data`. Override the directory with `SKIRRY_DATA` or `RELAY_DATA`.

`tools/export-railway-data.js` and `tools/import-railway-data.js` moved the
original SQLite data into Supabase. The importer refuses to overwrite a database
that is already active. Keep export files out of Git.
