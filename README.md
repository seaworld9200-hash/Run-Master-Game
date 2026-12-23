# 🏃‍♂️ Run Master (3D Endless Runner)

**Run Master** is a fast-paced, 3D endless runner web game built with **HTML5**, **CSS3**, **Vanilla JavaScript**, and **Three.js**. Dodge obstacles, collect coins, unlock outfits, upgrade power-ups, and travel across dynamic 3D worlds right in your browser!

---

## ✨ Features

- **4 Exciting Game Modes:**
  - **Endless:** Run as far as possible while the speed continuously increases.
  - **Mission:** Complete progressive coin-collection goals with increasing difficulty.
  - **Daily Challenge:** A fresh daily coin target with bonus rewards once per day.
  - **Time Challenge:** Collect as many coins as you can within 60 seconds.
- **6 Dynamic 3D Environments:** Automatically transitions through *City, Forest, Desert, Night City, Futuristic City,* and *Snow World* as you level up and cover distance.
- **Power-Ups & Upgrades:** Collect and upgrade **Magnet**, **Shield**, **Super Jump**, **Speed Boost**, and **2x Coins**.
- **Character Customization:** Unlock and wear 5 different outfits (*Original Black Suit, Casual, Sports, Futuristic,* and *Winter*).
- **Progression & Local Save:** Track your XP, Player Level, Missions, Daily Login Rewards, and Top 5 High Scores automatically via `localStorage`.
- **Synthesized Web Audio:** Built-in retro sound effects and background rhythm using the Web Audio API (no external audio files needed).
- **Cross-Platform Controls:** Supports Keyboard, Touch Swipes, and optional On-Screen Touch Buttons.

---

## 🎮 How to Play

| Action | Keyboard | Mobile / Touch |
| :--- | :--- | :--- |
| **Move Left** | `Left Arrow` or `A` | Swipe Left / On-Screen `◀` |
| **Move Right** | `Right Arrow` or `D` | Swipe Right / On-Screen `▶` |
| **Jump** | `Up Arrow`, `W`, or `Space` | Swipe Up / On-Screen `▲` |
| **Slide / Fast Drop** | `Down Arrow` or `S` | Swipe Down / On-Screen `▼` |
| **Pause / Resume** | `Esc` | Top-right `II` button |

---

## 🚀 Getting Started

Since the entire game is self-contained in a single HTML file, no build tools or installations are required:

1. **Clone or Download** this repository:
   ```bash
   git clone https://github.com
   ```
2. Open `index.html` in any modern web browser (Chrome, Edge, Firefox, Safari).

### 🌐 Deploy on GitHub Pages
1. Go to your repository **Settings** > **Pages**.
2. Under **Branch**, select `main` and `/ (root)`, then click **Save**.
3. Your live game link will be ready in a minute!

---

## 🛠️ Built With

- **HTML5 & CSS3** (Responsive HUD, Safe-Area Insets, Flexbox)
- **JavaScript (ES6+)** (Game Loop, Collision Detection, LocalStorage Save System)
- **[Three.js (r128)](https://threejs.org)** (3D Rendering, Lighting, Procedural Character & Obstacles)
- **Web Audio API** (Procedural Sound Effects & Music)

---

## 📄 License

This project is open-source and available under the [MIT License](LICENSE).
