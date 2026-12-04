# Neon Vanguard

A neon arcade space dodger you can play in any modern browser. Pilot a glowing vanguard craft, weave through incoming asteroids, and blast them apart as the rift gets faster and meaner. The start menu keeps a local top-10 leaderboard on this device.

No build step — open `index.html` or drop the folder on [GitHub Pages](https://pages.github.com/). Asset paths are relative (`./css`, `./js`) so the game works under a project-pages subpath such as `/neon-vanguard/`.

## How to play

- From the start menu, hit **Play** (or press Enter / Space).
- Survive as long as you can while asteroids drift in from the dark.
- Shoot rocks for points. Large and medium asteroids split into smaller shards.
- You have three shields. A hit knocks one out and gives you a brief invincible window. Lose all three and it's game over.
- Waves step up every several seconds: more rocks, higher speed, and bigger scores.
- You also earn a small survival bonus as time goes on.
- If a run makes the local top 10, enter a 3–10 character name to save score, wave, and date. Open **High Scores** any time from the menu.

## Controls

**Desktop**

| Action | Input |
| --- | --- |
| Move | Arrow keys or `WASD` |
| Shoot | `Space` or click / hold the mouse |
| Pause | `P` or `Esc` (or the II button) |
| Mute | `M`, the ♪ button, or **SOUND** on the menus |
| Start / play again | `Enter`, `Space`, or the on-screen button |

**Mobile and touch**

- Left virtual stick to steer
- Hold **FIRE** to shoot
- Tap **II** to pause, or the ♪ / **SOUND** control to mute
- Menus scroll if the screen is short (landscape phones included)

## Run it locally

Serve the folder (GitHub Pages does this for you once the repo is published):

```bash
python3 -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080).

Sound is synthesized in the browser with the Web Audio API — there are no audio files to host. Some browsers keep audio silent until the first tap or key press; the **PLAY** button counts.
