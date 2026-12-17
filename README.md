# Kamalak Okey

The Okey game from our village, with its own scoring (Kamalak rules), bots and online multiplayer.

- **Download / website:** https://kamalakokey.github.io/kamalak-okey/
- **Play in the browser:** https://kamalakokey.github.io/kamalak-okey/play/

## Folders
- `docs/` – the website (GitHub Pages): download page, `KamalakOkey.apk`, and the web version in `docs/play/`.
- `server/` – the multiplayer server (Node.js + WebSocket). Deployed on Render using `render.yaml`.
- `android/` – the Android Studio project that wraps the game into an APK.

## Updating the game
1. Replace `docs/play/index.html` with the new game file (and `android/app/src/main/assets/index.html`).
2. Build a new APK in Android Studio (Build → Generate App Bundles or APKs → Generate APKs) and copy it to `docs/KamalakOkey.apk`.
3. Commit and push – the website updates by itself.
