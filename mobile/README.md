# SellerOS Mobile

React Native + Expo (SDK 58) + Expo Router + strict TypeScript mobile application for **SellerOS** (Android-first, iOS-compatible codebase).

## Modes

- **Preview mode (`EXPO_PUBLIC_APP_MODE=preview`)**: Opens the sign-in screen; choose Preview explicitly for labeled synthetic data. Never silently falls back from API mode.
- **API mode (`EXPO_PUBLIC_APP_MODE=api`)**: Connects to the existing SellerOS FastAPI backend and Firebase Auth Emulator (or configured Firebase project).

## Prerequisites

- Node.js 20+ (verified locally on Node 26.7.0 / npm 11.19.0)
- For Android testing: Android Emulator or Expo Go on a physical Android device
- For API mode: SellerOS local backend + Firebase emulators running from repo root (`.\.venv\Scripts\python.exe scripts/project.py dev` and `.\.venv\Scripts\python.exe -m api.local_seed`)

## Local Setup

All commands run strictly inside `mobile/`:

```bash
cd mobile
npm install
copy .env.example .env
```

Start Expo locally:

```bash
npm start
# or
npm run android
npm run web
```

## Networking: Emulator vs Physical Android Device

On an Android device or emulator, `localhost` refers to the phone itself, not your Windows PC.

| Target | `EXPO_PUBLIC_API_BASE_URL` | `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` |
|---|---|---|
| Android Emulator | `http://10.0.2.2:8000` | `http://10.0.2.2:9199` |
| Physical Android device on LAN | `http://<PC-LAN-IP>:8000` | `http://<PC-LAN-IP>:9199` |
| Local Web preview | `http://127.0.0.1:8000` | `http://127.0.0.1:9199` |

### Physical Device Checklist (Windows)

1. Ensure the PC and phone are on the same Wi-Fi/LAN.
2. Bind the local API/emulators to your LAN interface if needed and allow inbound TCP on ports `8000` and `9199` in Windows Defender Firewall for Private networks only.
3. Local cleartext HTTP (`http://`) is intended strictly for local emulator/LAN development builds; never weaken production HTTPS transport.

## Verification Commands

Run inside `mobile/`:

```bash
npm run typecheck   # tsc --noEmit (strict TypeScript)
npm run lint        # eslint .
npm run test        # jest --watchAll=false
npm run verify      # typecheck + lint + test
```

## Platform & Build Limitations

- **iOS**: Codebase uses cross-platform Expo/React Native APIs (`SafeAreaView`, `KeyboardAvoidingView`, `expo-secure-store`), but iOS simulator/Xcode builds cannot be executed on this Windows host.
- **Voice upload**: Backend requires mono 16-bit 16 kHz PCM WAV (<=30s, <=1 MiB). Native PCM WAV recording/conversion is not enabled in this local build; the voice action is honestly disabled with an explanatory notice rather than uploading renamed AAC/M4A.
- **Simulations**: Outgoing messaging channels and courier dispatch/delivery actions are simulated and labeled in the UI.
