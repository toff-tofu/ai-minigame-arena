# Relay Tank Arena

Relay is an online top-down tank game. Fit a chassis, teach it commands in a private range, then issue those commands in a live duel.

## Run locally

Use Node.js 24 or later.

```sh
npm ci
npm test
npm start
```

Open `http://127.0.0.1:4173`. For a two-pilot test, use a second browser or a private window. Tabs in the same browser share the guest pilot.

## Play

1. **Hangar.** Drag guns, lasers, and shield coils from the rack onto four chassis nodes. Drag between nodes to swap pieces or onto Remove to detach them. On touchscreens, select a component or Remove, then tap a node. The chassis supplies 8 energy. Matching weapons fire together.
2. **Training.** Select Move and choose an empty range cell. The bot plans a path around cover. Select a fitted weapon and pick the dummy within range and line of sight. Practice Raise shield with a coil installed. Completing a goal saves that command for future duels. These are goal-directed routines unlocked through practice.
3. **Dueling.** Train Move and a fitted weapon to enter random matchmaking or a friend room. Both pilots command their trained tanks in one of three arenas. Movement takes one cell per server tick. Shots require clear sight, weapons recharge between shots, and a raised shield reduces damage for three seconds. Reduce the opponent’s 100 hull to zero to win. Sixty seconds without a successful command forfeits the match. Simultaneous inactivity is a draw.
4. **Progress.** Each completed duel grants one XP. Every 100 XP advances a tier up to tier 10. Duel skill is lifetime wins plus half of draws divided by finished duels, displayed as a percentage. Recent duels show opponents, arenas, and outcomes.

## Hosting

Run one Node service with `npm start`. Railway supplies `PORT`. Live matches, training sessions, and matchmaking run in memory and end if the service restarts. PostgreSQL persists tank loadouts, learned commands, counters, and results. Without a database, that data lasts for the life of the server process.

Set `DATABASE_URL` to your PostgreSQL connection string. To enable Google accounts, set `APP_ORIGIN` to the public HTTPS origin and supply `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Register `APP_ORIGIN/auth/google/callback` with Google using your actual origin. Existing Google accounts and usernames carry over. Tank progression has its own tables. Guest pilots are tied to browser storage, and signed-in pilots use their account hangar across devices.
