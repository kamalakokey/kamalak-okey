Kamalak Okey - Android project

Build the APK:
1. Install Android Studio (free): https://developer.android.com/studio
2. Open Android Studio > Open > choose this KamalakOkey folder. Wait until "Gradle sync" finishes
   (the first time it downloads the Android tools, which can take 5-15 minutes).
3. Menu: Build > Build App Bundle(s) / APK(s) > Build APK(s).
4. When it's done click "locate". The file is app/build/outputs/apk/debug/app-debug.apk
5. Copy that APK to your phone and open it to install (allow "install unknown apps" when asked).

Updating the game later: replace app/src/main/assets/index.html (and songs/ + songs/list.json), then build again.
