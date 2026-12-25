# Run Master 3D Pro

An advanced 3D endless runner game built with Three.js — original code and art inspired by classic lane-runner games. Dodge obstacles, jump, slide, switch lanes, collect coins and keys, grab power-ups (magnet, super sneakers, hoverboard), complete missions, claim daily rewards, and survive as the speed keeps increasing!

## How to Play

| Action | Keyboard | Mobile |
| --- | --- | --- |
| Switch lane | ⬅️ ➡️ or A / D | Swipe left / right, or tap buttons |
| Jump | ⬆️ / W / Space | Swipe up |
| Slide | ⬇️ / S | Swipe down |
| Pause | P or Esc | Pause button |
| Sound on/off | M | Sound button |

- **Barriers & cones** — jump over them.
- **Overhead bars** — slide under them.
- **Tall blocks** — dodge them by switching lanes.
- **Coins** give bonus points. Every 25 coins restores a life (max 3).
- You have **3 lives**. The game gets faster the longer you survive.
- **Character selection:** choose from 4 runner characters (Nova, Blaze, Volt, Mint) on the start screen before playing.
- **Power-ups:** magnet, shield, hoverboard, super sneakers, jetpack, and keys (use a key to revive after game over).
- **Missions & daily rewards:** complete 5 missions and claim 7-day daily rewards for coins and keys.
- Note: best score, wallet, and character choice are kept for the current session.

## Run Locally

No build step needed. Just open the HTML file in any modern browser.
It is a single self-contained file (Three.js is included, with CDN fallback).

## Put It on GitHub Pages

1. Create a new repository on GitHub (for example `run-master-3d-pro`).
2. Rename `run-master-3d-pro.html` to `index.html` and upload it (and this `README.md`) to the repository root.
3. Go to **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**, select the `main` branch and `/ (root)` folder, then save.
5. After a minute, your game will be live at:
   `https://<your-username>.github.io/run-master-3d-pro/`

## Tech

- HTML5 + CSS3
- JavaScript
- [Three.js](https://threejs.org/) (CDN)
- WebAudio API for sound effects (no audio files needed)
