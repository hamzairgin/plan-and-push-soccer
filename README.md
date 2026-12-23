# Plan & Push Soccer 3D

A bright, toy-like 3D browser soccer game inspired by the simultaneous turn-based **"Plan & Push"** gameplay of *Knockout Penguin* — **100% static frontend** powered by Three.js and **PeerJS (WebRTC)** so you can host it completely free forever on **GitHub Pages** with zero backend servers!

## Features
- **Simultaneous Turn-Based Cycles:** `PLAN!` (6.0s) → `PUSH!` (2.8s) with arcade physics, bouncy collisions, momentum, and goal celebrations.
- **Training Mode (vs. Bots):** Play immediately as Outfield or Goalkeeper with smart AI teammates (showing planned arrows!) and opponents.
- **Serverless P2P Online Multiplayer (PeerJS / WebRTC):**
  - Whoever clicks **Create Room (Host)** acts as the authoritative host directly in their browser.
  - Generates a 4-character room code and a one-click **Copy Invite Link** (`?room=CODE`).
  - Friends join straight into your lobby via the invite link or code — no backend, no credit card, no server limits!
  - Enforces **team-only fog-of-war** on planning arrows and real-time goalkeeper rail movement.
- **Balanced Gameplay:**
  - **Dynamic Pitch Scaling:** `2v2` (`1.0x`), `3v3` (`1.25x`), `4v4` (`1.5x`), `5v5` (`1.75x`) with scaled checkered grass grid & adaptive camera framing.
  - **Larger Goals:** +28–29% wider and taller (`3.15`) so curved and corner shots feel rewarding.
  - **Balanced Goalkeepers:** Slower lateral speed (`8.6 u/s`, dive `13.5 u/s`) with smooth inertia and a 200 ms AI reaction delay.

## Host Free Forever on GitHub Pages
1. Create a new repository on [GitHub](https://github.com/new) (e.g. `plan-and-push-soccer`).
2. Upload the project files (making sure the `docs/` folder and everything inside it is included — including `docs/.nojekyll`, `docs/index.html`, `docs/styles.css`, `docs/src/`, and `docs/vendor/`).
3. Go to your repo's **Settings → Pages**.
4. Under **Build and deployment**:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` and folder **`/docs`**
   - Click **Save**.
5. After ~1 minute, your permanent free game URL will be live at:
   `https://<YOUR_USERNAME>.github.io/<REPO_NAME>/`
