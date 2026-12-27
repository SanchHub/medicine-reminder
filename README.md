# Sanotick

![Sanotick: Take it. Tick it.](docs/sanotick-logo.png)

Sanotick is a medicine reminder for iPhone and Android, from one code base (Expo SDK 58, React Native, TypeScript). It reminds people to take their medicines, records whether each dose was taken, and reminds them of tests and appointments. Everything is stored on the phone. There is no account and no server.

![The Today, Visits, Week and Medicines screens](docs/sanotick-screens.png)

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

## Commands

- `npm test`: rules for doses, supply, history and alerts
- `npm run typecheck`
- `npx expo prebuild --platform android`, then `cd android && ./gradlew assembleRelease`: build the Android file

## Before the app stores

- The app id is `com.sanotick.app`. It cannot change after release, so check the name in the trademark registers first.
- Keep `slug` in `app.json` as `medicine-reminder`. Expo Go stores saved medicines under it, so changing it makes the app start empty there.
- Sign with your own key. The test build uses the shared debug key.
- Consider Apple's time-sensitive notification entitlement, so that reminders can come through Focus.
- Write a privacy policy. Both stores require one, and this app holds health information.

## License

No license has been chosen for this app. `LICENSE-expo-template.txt` covers only the Expo starter files it began from.
