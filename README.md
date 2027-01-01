# Gavel XI

A live cricket auction for 2 to 10 friends on their phones. When the last lot is sold, every phone shows the winner.

Node.js 20+, Express and Socket.IO. No database, no accounts, no build step.

## Play tonight from your computer

1. Install [Node.js 20 or newer](https://nodejs.org) and [cloudflared](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).
2. In this folder:

   ```bash
   npm install
   npm start
   ```

3. In a second terminal:

   ```bash
   cloudflared tunnel --url http://localhost:3000
   ```

4. Open the `https://….trycloudflare.com` address it prints (not localhost, or your invite link won't work for friends), create a room, and tap **Invite friends**.

Keep the computer awake. The link stops working when you close either terminal.

## Put it on a permanent link (Render, free)

1. Put this folder in a GitHub repository:

   ```bash
   git init && git add . && git commit -m "Gavel XI"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/gavel-xi.git
   git push -u origin main
   ```

2. Sign in at [render.com](https://render.com), choose **New > Blueprint**, and pick the repository. `render.yaml` holds the settings.
3. When it finishes, share the `https://….onrender.com` address.

A free Render service sleeps after 15 minutes without traffic and takes about a minute to wake, so open the link before your friends do.

## How the winner is decided

Each team's score is the total rating of its best XI, worked out automatically:

- at least 1 wicketkeeper
- at least 5 bowlers or all-rounders, and at most 7 bowlers
- at most 4 overseas players
- a place that cannot be filled scores 0

Highest score wins. A tie goes to the team with more money left. If that is level too, they are joint winners. The same screen appears if the host ends the auction early.

## Open rooms and settings

The home screen lists **Your rooms** (every room this phone has a team in) and **Open rooms** (every other room with a free team, waiting or already bidding). Anyone with the site link can join an open room, and someone who joins late gets a full purse. The host can hide a room with **Who can find this room** before the start.

Every new room starts with the defaults in `DEFAULTS` (`game.js`): 10 second timer, full auction, ₹100 Cr purse, squads of 15, listed.

## Invites and the link preview

Invites work from the waiting room and, until all 10 teams are taken, during bidding. The card WhatsApp shows for the link comes from the `og:` tags in `public/index.html` and `public/preview.png`. If the site moves to a new address, update the image address there.

## Admin screen

`/admin` shows who is online, every room with its teams, and a feed of what has happened. It is read-only and stays off until you set a password:

1. In Render, open the service, then **Environment**, and add `ADMIN_PASSWORD` with a value of at least 12 characters that you use nowhere else.
2. Save. Render redeploys, which ends any auction in progress.
3. Open `/admin` on the site and sign in.

Never put the password in the code or the repository. Figures and history are kept in memory, so they start again whenever the server restarts or sleeps.

## Player stats

`stats.js` holds IPL career figures from 2008 to the 2026 final, computed from [Cricsheet](https://cricsheet.org) ball-by-ball data (Open Data Commons Attribution License). They do not update by themselves. Matches abandoned without a ball bowled are not counted.

## Change things

| What | Where |
| --- | --- |
| Players, base prices, ratings | `players.js` |
| Player countries (flags) | `COUNTRIES` in `players.js`, pictures in `public/flags` |
| Default room settings | `DEFAULTS` in `game.js` |
| Player stats | `stats.js` |
| Team names and colours | `TEAMS` in `game.js` |
| Bid increments | `increment()` in `game.js` |
| XI rules | `bestXI()` in `game.js` |

Ratings and base prices are estimates made up for game balance, not official figures.

## Good to know

- Rooms are kept in memory. Restarting or redeploying the server ends any auction in progress.
- Run one server instance only. Several would each have their own rooms.
- **Home** keeps your team in that room; **Leave room** gives it up. Empty rooms are deleted after 30 minutes.
- Before redeploying, open `/healthz` and check `live` is 0.
- A dropped phone rejoins its own team automatically. The auction keeps running while anyone is left to bid, bots included. It pauses only when there are no bots and nobody is connected.
- `npm test` runs the rules and full bot-only auctions.
