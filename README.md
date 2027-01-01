# Sanotick

![Sanotick: Take it. Tick it.](docs/sanotick-logo.png)

Sanotick is a medicine reminder for iPhone and Android, from one code base (Expo SDK 58, React Native, TypeScript). It reminds people to take their medicines, records whether each dose was taken, and reminds them of tests and appointments. It can also read a photo of a prescription with AI and fill in the medicines for you to check. Medicines and records are stored on the phone. An account is needed only to email a relative after 3 days without a tick. What leaves the phone is a prescription photo you choose to scan and, with an account, the details listed below.

![The Today, Visits, Week and Medicines screens](docs/sanotick-screens.png)

## Try it in a browser

**https://sanchhub.github.io/medicine-reminder/** opens for anyone, with no account and nothing to install. It is the same app, with these differences:

- Reminders ring only while the page is open. The phone app reminds you even when it is closed.
- Medicines are saved only in that browser. Signing in does not copy them to another one.
- The prescription scan shows everyone a made-up prescription and the answer Claude gave for it. Once the scanner below is set up, visitors can also scan their own photo.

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

A public page must not hold an AI key, so `server/online.mjs` runs on Cloudflare Workers and keeps it. Anyone who opens the page can use it, so it allows 40 scans a day for everyone together and 10 from one internet address (`wrangler.jsonc`). People on the same Wi-Fi usually share an address. It does not store photos or addresses.

1. In Cloudflare, under Workers & Pages, create an application from this GitHub repository. Keep the name `sanotick-scan` and the default deploy command.
2. In its Settings, under Variables and Secrets, add `ANTHROPIC_API_KEY` with the type Secret. Never put it in this repository. Use a key from its own Claude Console workspace with a monthly spend limit.
3. Set `EXPO_PUBLIC_SCAN_URL` in `.github/workflows/web.yml` to the scanner's address. The address is not a secret.

To stop scans, delete the secret.

## Email a relative after missed days

Under Medicines, or the bell on Today, a person can sign in and add a relative's name, relation and email address. If no medicine is ticked for 3 days in a row, they get an email, with a copy to the relative.

- **Signing in** takes an email address and a 6-digit code, with no password. One phone or browser is signed in at a time, because the server hears the ticks of only one.
- **What counts:** a day counts if a medicine was due on it and nothing was marked as taken, whether late or on time. A skipped dose is not a tick. Days without medicines are left out. The email goes out at 9 AM the next morning, once, and not again until after the next tick.
- **How:** `src/lib/missed.ts` works out when the email is due. The app tells the server after every change, and each tick moves that moment later. If the phone goes quiet, the server's alarm goes off by itself (`server/account.mjs`). So a phone that is off or offline for 3 days also causes an email, and the email says so.
- **What the server keeps:** the email address, both names, the relation, the relative's address, and the next 3 dates. Never the medicines. "Delete account" removes it all, except the address of a relative who asked not to be emailed.
- **The relative** can stop the copies with a link in each email.
- **Limits:** 150 codes and test emails a day for everyone together, 20 from one internet address, and 3 test emails for one account. An alert is sent at most every 2 days.

To turn it on, with a free [Brevo](https://www.brevo.com) account:

1. In Brevo, add and verify a sender address. Without your own domain, Brevo replaces it with one of its own addresses, and more emails may land in spam.
2. Create an API key. In Brevo's Security settings, under Authorized IPs, make sure unknown addresses are not blocked, because Cloudflare has no fixed one.
3. In Cloudflare, in the settings of `sanotick-scan`, add two variables with the type Secret: `BREVO_API_KEY`, and `MAIL_FROM` with the sender address. Never put them in this repository.

To stop all emails, delete `BREVO_API_KEY`.

## Commands

- `npm test`: rules for doses, supply, history and alerts, the prescription scan, and the emails after missed days
- `npm run typecheck`
- `npx expo export --platform web`: build the web version into `dist/`
- `npx expo prebuild --platform android`, then `cd android && ./gradlew assembleRelease`: build the Android file

## Before the app stores

- The app id is `com.sanotick.app`. It cannot change after release, so check the name in the trademark registers first.
- Keep `slug` in `app.json` as `medicine-reminder`. Expo Go stores saved medicines under it, so changing it makes the app start empty there.
- Sign with your own key. The test build uses the shared debug key.
- Consider Apple's time-sensitive notification entitlement, so that reminders can come through Focus.
- Write a privacy policy. Both stores require one, and this app holds health information. It must say that scanned photos go to Anthropic, and that names and email addresses go to Cloudflare and Brevo.

## License

No license has been chosen for this app. `LICENSE-expo-template.txt` covers only the Expo starter files it began from.
