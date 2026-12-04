# Neon Vanguard

A neon arcade space dodger you can play in any modern browser. Pilot a glowing vanguard craft, weave through incoming asteroids, and blast them apart as the rift gets faster and meaner. Your best score is saved on this device.

No build step — open `index.html` or drop the folder on [GitHub Pages](https://pages.github.com/).

## How to play

- Survive as long as you can while asteroids drift in from the dark.
- Shoot rocks for points. Large and medium asteroids split into smaller shards.
- You have three shields. A hit knocks one out and gives you a brief invincible window. Lose all three and it's game over.
- Waves step up every several seconds: more rocks, higher speed, and bigger scores.
- You also earn a small survival bonus as time goes on.
- Beat your best to set a new high score (stored in `localStorage`).

## Controls

**Desktop**

| Action | Input |
| --- | --- |
| Move | Arrow keys or `WASD` |
| Shoot | `Space` or click / hold the mouse |
| Mute | `M` or the ♪ button |
| Start / redeploy | `Enter`, `Space`, or the on-screen button |

**Mobile and touch**

- Left virtual stick to steer
- Hold **FIRE** to shoot
- Tap the ♪ button to mute

The game is designed for both landscape and portrait phones, with a full-screen canvas and on-screen controls.

## Run it locally

Serve the folder (GitHub Pages does this for you once the repo is published):

```bash
python3 -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080).

Sound is synthesized in the browser with the Web Audio API — there are no audio files to host. Some browsers keep audio silent until the first tap or key press; the **ENGAGE** button counts.
