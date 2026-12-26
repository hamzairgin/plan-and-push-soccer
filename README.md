# PlanBall

A bright, stylized 3D simultaneous turn-based arcade football game — **100% static frontend** powered by Three.js and **PeerJS (WebRTC)**, hosted free forever on **GitHub Pages** with zero backend servers!

**Play Live:** https://hamzairgin.github.io/PlanBall/

## Features
- **Simultaneous Turn-Based Cycles:** `PLAN!` → `PUSH!` with responsive arcade physics, curve & loft strike-point aiming, one-touch shots (`Gelişine Şut`), bouncy collisions, and goal celebrations.
- **3 Selectable Arenas (+ Realistic Grass Stadium):** `Sokak`, `Halısaha` (overhead ceiling net), `Orman`, and open-air regulation `Gerçekçi` mode in Tournaments.
- **Training Mode (vs. Bots):** Play immediately as Outfield or Goalkeeper with smart role-based AI teammates and opponents.
- **16-Team Knockout Tournament (`Son 16`):** Symmetric Champions-League-style bracket with Golden Goal overtime in Solo or Co-op Online modes.
- **Serverless P2P Online Multiplayer (PeerJS / WebRTC):**
  - Whoever clicks **Create Room (Host)** acts as the authoritative host directly in their browser.
  - Generates a 4-character room code and a one-click **Copy Invite Link** (`?room=CODE`).
  - Friends join straight into your lobby with team-only fog-of-war on planning arrows and real-time curved-arc goalkeeper controls.
- **Accounts, Customization & Leaderboard:**
  - Google Sign-In + Anonymous Guest fallback powered by Firebase.
  - Custom 3D vinyl-toy characters with 7 sculpted hairstyles, 2 glasses styles, skin/hair/boot colors, 6 team kits, and jersey numbers.
  - Global Leaderboard (`Toplam` & `Maç Başına` for Goals & Assists).

## Host Free Forever on GitHub Pages
1. Create a repository on [GitHub](https://github.com/new) (e.g. `planball`).
2. Upload the project files (making sure the `docs/` folder and everything inside it is included — including `docs/.nojekyll`, `docs/index.html`, `docs/manifest.json`, `docs/styles.css`, `docs/assets/`, `docs/src/`, and `docs/vendor/`).
3. Go to your repo's **Settings → Pages**.
4. Under **Build and deployment**:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` and folder **`/docs`**
   - Click **Save**.
5. Your game will be live at `https://hamzairgin.github.io/PlanBall/`.
