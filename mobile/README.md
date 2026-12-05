# DSA Sounds mobile app

## Local API connection

Copy `.env.example` to `.env`. `EXPO_PUBLIC_API_URL` is the hosted API fallback; during Expo development the app first checks the local API and uses it when available. Set `EXPO_PUBLIC_LOCAL_API_URL` to your computer's LAN IP and backend port (default `5000`) when using Expo Go on a physical phone; `localhost` on the phone refers to the phone itself. If the local backend is stopped or unavailable, requests use the hosted API. Restart Expo after changing `.env`.

## Google sign-in

Set the platform-specific Google OAuth client IDs in `.env`. The web client ID must match the audience configured by the backend. Google OAuth redirects require a custom app scheme and a development build; Google sign-in cannot be tested in Expo Go. Username/email and password authentication remain available in Expo Go.

After changing native app configuration or adding native Expo modules, create a new development build. Restart Metro with `npx expo start --clear`.

## Public deployment and Android APK

The backend must be publicly reachable over HTTPS before building a shareable APK.

For an internal Android test build, run `npx eas-cli build --profile internal --platform android` from `mobile`. The `internal` profile extends `preview` and uses internal distribution.

1. Connect the project to Render and create a Blueprint from the root `render.yaml`.
2. In the Render service settings, set `MONGODB_URI` to a production MongoDB Atlas connection string. Never put this value in the repository or mobile app.
   If you use Google sign-in, also set the backend `GOOGLE_CLIENT_ID` in Render to the web OAuth client ID.
3. Wait for the deployment to finish, then confirm `https://<render-service>.onrender.com/health` returns a healthy response.
4. Configure `EXPO_PUBLIC_API_URL` in the Expo project's `production` environment to the Render service URL (without a trailing slash). For Google sign-in, add the matching `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` values to this environment too.
5. From `mobile`, run `npx eas-cli login`, then `npx eas-cli build:configure` if this Expo project has not been linked to an EAS project yet. Follow the prompts to link the project.
6. Run `npx eas-cli build --profile production --platform android`. The build artifact is an APK; share the resulting EAS download link with users.

The APK includes the API URL at build time. If the backend URL changes, update the Expo production environment variable and build a new APK. Keep production credentials in provider dashboards, not in source control.

## App functionality

- Two primary destinations: Listening and Playlists.
- Search uses the authenticated `GET /api/songs/search` endpoint.
- Upload accepts MP3/M4A tracks up to the API's 15 MB limit.
- Playlist creation, stack-order playback, song add/remove, and playlist deletion use the authenticated playlist API.
- Audio playback continues when the app is backgrounded or the screen is locked, with native lock-screen playback controls.
- Access and refresh tokens are stored in SecureStore and access tokens are refreshed on `401`.
- The sun/moon control switches the application between day and night palettes.
