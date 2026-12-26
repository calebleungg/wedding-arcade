# Wedding Arcade

The menu for Jenny & Caleb's wedding games. Guests open it on their phones and pick a game.

| Repo | What it is | Live at |
| --- | --- | --- |
| `wedding-arcade` | The menu, with each game's current leader | https://calebleungg.github.io/wedding-arcade/ |
| `leap-of-love` | Tilt to steer, bounce upwards | https://calebleungg.github.io/leap-of-love/ |
| `aisle-be-there` | Tap and swipe to hop up the aisle | https://calebleungg.github.io/aisle-be-there/ |
| `tiers-of-joy` | Tap to stack a wedding cake | https://calebleungg.github.io/tiers-of-joy/ |

A fourth game, **Tug of Vows**, lives in this repo's `tug-of-vows/` folder: https://calebleungg.github.io/wedding-arcade/tug-of-vows/. It is a tapping race between phones, 1 v 1 or in teams of up to three a side, with no leaderboard.

A fifth, **Last Slice**, lives in `last-slice/`: https://calebleungg.github.io/wedding-arcade/last-slice/. It is a reaction game for two to six phones: grab when the couple shout "Cake!", not when it's a fake.

A sixth, **Bouquet Bomb**, lives in `bouquet-bomb/`: https://calebleungg.github.io/wedding-arcade/bouquet-bomb/. It is hot potato for two to six phones: flick the ticking bouquet to someone else before it goes off. The last guest standing wins.

## How it is built

- Plain HTML, CSS and JavaScript. No build step, no dependencies. This repo is one `index.html`; each game is `index.html` + `game.js` + `assets/`.
- The pages link to each other with relative paths (`../leap-of-love/`), so check the repos out side by side and keep the repo names.
- Things meant to be changed sit in the `Edit me` block at the top of each script.
- Guests play on phones: keep it touch-first, and test at about 390×844.

## Deploy

GitHub Pages serves the `main` branch of each repo. Merging to `main` puts the change live for guests within a minute or two; there is no staging copy. To undo, revert the commit on `main`.

## Leaderboard

One Firebase Realtime Database (project `leap-of-love-2f1f30`) holds all three boards: `/scores` (Leap of Love), `/aisle` and `/tiers`. The menu and the games call it over plain HTTPS, with no Firebase SDK and no key.

- Its access rules live in `leap-of-love/database.rules.json`. Merging a change to that file publishes it through a GitHub Actions workflow in `leap-of-love`; that repo's `CLAUDE.md` has the details.
- Anyone can read the boards. Each phone writes one entry, and its score can only go up. Names are at most 16 characters and scores at most 100,000. A new board or field needs a rules change first.
- These are guests' real scores. Never send test scores to it.

## Tug of Vows

- One phone starts a game and shows a QR code and a four-letter code; the others join. They all share one record, `/tug/<code>`, in the same database. Its shape is described above `STAMP` in `tug-of-vows/game.js`.
- In a team game, players choose their own side, and each side pulls with the average of its connected players. A phone that drops out stops counting (its taps are marked `-1`); one that just stops tapping still counts.
- No phone decides who won. Each works it out from the same quarter-second tap counts, so keep `judge()` free of anything only one phone knows.
- `/tug` needs the rules in `leap-of-love/database.rules.json` to be published. Without them, the game says two-phone games aren't switched on.
- Faces come from `../aisle-be-there/assets/`.
- **Test links:** `?demo` plays the computer by itself; add `&nobot` to tap by hand. Neither touches the database. On localhost, `?db=http://127.0.0.1:9000` uses another database.

## Last Slice

- It works like Tug of Vows, with everyone for themselves, and uses its `qr.js`. The rooms are in `/slice/<code>`; their shape is described above `STAMP` in `last-slice/game.js`.
- Every phone works out the same words and timing from the code and game number (`script()`), so changing the words, `DECOYS` or the timings also needs the `game.js?N` number in `index.html` raised. Two phones on different versions would disagree.
- Each phone times its own player from when the word appears on its own screen, so lag doesn't decide who wins. Keep `standings()` free of anything only one phone knows.
- The game carries on if any player leaves, including whoever started it.
- **Test links:** the same as Tug of Vows: `?demo`, `&nobot` and, on localhost, `?db=`.

## Bouquet Bomb

- It works like Last Slice, and also uses `tug-of-vows/qr.js`. The rooms are in `/bomb/<code>`; their shape is described above `STAMP` in `bouquet-bomb/game.js`.
- A game is a list of steps (throws and bangs). Only whoever has the bouquet writes the next one, the rules never let a step change, and every phone replays the same list. Keep `replay()` free of anything only one phone knows.
- The fuse burns only while someone is holding the bouquet, timed on their own phone, so lag doesn't cost anyone. If the holder's phone goes quiet, the others write the step for it (`coverFor()`).
- The fuses come from the code and game number (`script()`), so changing `fuse`, `hearts`, `CHANCE` or `LEAST` also needs the `game.js?N` number in `index.html` raised.
- **Test links:** the same as Last Slice: `?demo`, `&nobot` and, on localhost, `?db=`.

## Test

    node tools/smoke.js                    # local checkouts, side by side
    node tools/smoke.js --live             # the deployed site
    node tools/smoke.js --shots /tmp/shots # also save screenshots

It opens the menu, plays every game to game over and checks its leaderboard. Locally it also plays Tug of Vows, Last Slice and Bouquet Bomb between phones. It takes about a minute and a half, the length of a game of Last Slice. The database is faked, so nothing reaches the real one. It needs Playwright with Chromium.
