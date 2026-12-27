# Sanotick

![Sanotick: Take it. Tick it.](docs/sanotick-logo.png)

Sanotick is a medicine reminder for iPhone and Android, from one code base (Expo SDK 58, React Native, TypeScript). It reminds people to take their medicines, records whether each dose was taken, and reminds them of tests and appointments. It can also read a photo of a prescription with AI and fill in the medicines for you to check. Medicines and records are stored on the phone, with no account. The one thing that leaves the phone is a prescription photo you choose to scan.

![The Today, Visits, Week and Medicines screens](docs/sanotick-screens.png)

## Try it in a browser

**https://sanchhub.github.io/medicine-reminder/** opens for anyone, with no account and nothing to install. It is the same app, with these differences:

- Reminders ring only while the page is open. The phone app reminds you even when it is closed.
- Medicines are saved only in that browser.
- The prescription scan shows everyone a made-up prescription and the answer Claude gave for it. People with the access code can scan their own photo, once the scanner below is set up.

`.github/workflows/web.yml` tests the app and publishes this page after every change to `main`. The repository's Settings > Pages > Source must be set to "GitHub Actions".

## Try it on a phone

**Android:** build the Android file (see Commands) and install it. Android asks you to allow installs from the app you opened it with.

**iPhone:** Apple does not allow installing a file directly. On a Mac with Node 22.13 or later:

1. Install Expo Go from the App Store. It must support SDK 58.
2. In this folder, run `npm install`, then `npx expo login`. A free Expo account is enough.
3. In Expo Go, sign in with the same account. Expo Go on an iPhone opens the app only when both match.
4. Run `npx expo start --go`, and scan the code with the iPhone camera. The phone and the Mac must be on the same Wi-Fi.

For an app that stays on the iPhone without the Mac, use TestFlight, which needs an Apple Developer Program membership.

## How reminders work

- `src/lib/plan.ts` works out every alert from the saved data. Medicines due together share one alert. It has no phone code, so it is easy to test.
- `src/lib/notify.ts` makes the phone's waiting alerts match that plan after every change and each time the app opens.
- A dose that is not marked gets one follow-up after 30 minutes. This is planned for today and tomorrow, and renewed when the app opens.
- **Loud alarm** is on unless it is turned off under the bell on Today. The alert rings again each minute until the dose is marked: 3 times in all in an installed app, with a 29 second alarm (`assets/dose_alarm.wav`), and 5 times in Expo Go, which can only play the phone's own sounds.
- Android plays it at the alarm volume. An iPhone plays it at the ringtone volume, and not in Silent Mode or a Focus. Apple's AlarmKit (iOS 26 and later) can ring through both, but it needs an installed app and is not used yet.
- Alerts are planned up to 30 days ahead. An iPhone holds only 64 waiting alerts, so with many daily times the plan is shorter. A day before it runs out, an alert asks the person to open the app.
- Android uses alarm-clock delivery, which needs the "Alarms & reminders" permission. The app asks for it.

## Prescription scan

Take or choose a photo, and Claude, Anthropic's AI, lists the medicines, amounts and times. Nothing is saved until the person marks each medicine as matching the paper. What the paper does not say is left empty to fill in, and doubtful readings are pointed out.

To turn it on, sign in to a Claude Console account that has credit, on the computer that runs the app. Each scan is paid for from that account.

```
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npx expo start --go
```

A key can also go in a file named `.env.local`, as `ANTHROPIC_API_KEY=...`. Git ignores that file. Never put a key in a name that starts with `EXPO_PUBLIC_`, because those values become part of the app.

- `server/scan.mjs` sends the photo to Claude. It runs inside the computer's Expo server (`metro.config.js`), so the key never reaches the phone. It does not store photos. Others on the same Wi-Fi can reach it, so it stops after 40 scans an hour.
- `src/lib/scan.ts` checks the AI's answer and turns it into medicines to confirm.
- An installed app does not offer the scan, because it has no computer to ask. For that, host `server/scan.mjs` online with sign-in and limits for each user, and build the app with `EXPO_PUBLIC_SCAN_URL` set to its address.
- To try it, use [the made-up prescription](docs/sample-prescription.png).

### The scanner on the web

A public page must not hold an AI key, so `server/online.mjs` runs on Cloudflare Workers and keeps it. It asks for an access code, allows 40 scans a day for everyone together (`SCANS_PER_DAY` in `wrangler.jsonc`), and stops an address for an hour after 10 wrong codes. It does not store photos.

1. In Cloudflare, under Workers & Pages, create an application from this GitHub repository. Keep the name `sanotick-scan` and the default deploy command.
2. In its Settings, under Variables and Secrets, add two entries of the type Secret: `ANTHROPIC_API_KEY`, and `ACCESS_CODE` with at least 8 characters. Never put either in this repository. Use a key from its own Claude Console workspace with a monthly spend limit.
3. Set `EXPO_PUBLIC_SCAN_URL` in `.github/workflows/web.yml` to the scanner's address. The address is not a secret.

To change the code or stop scans, change or delete the secret.

## Commands

- `npm test`: rules for doses, supply, history and alerts, and the prescription scan
- `npm run typecheck`
- `npx expo export --platform web`: build the web version into `dist/`
- `npx expo prebuild --platform android`, then `cd android && ./gradlew assembleRelease`: build the Android file

## Before the app stores

- The app id is `com.sanotick.app`. It cannot change after release, so check the name in the trademark registers first.
- Keep `slug` in `app.json` as `medicine-reminder`. Expo Go stores saved medicines under it, so changing it makes the app start empty there.
- Sign with your own key. The test build uses the shared debug key.
- Consider Apple's time-sensitive notification entitlement, so that reminders can come through Focus.
- Write a privacy policy. Both stores require one, and this app holds health information. It must say that scanned photos go to Anthropic.

## License

No license has been chosen for this app. `LICENSE-expo-template.txt` covers only the Expo starter files it began from.
