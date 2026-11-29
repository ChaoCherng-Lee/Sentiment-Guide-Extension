# Sentiment Guide for Android (Plan Phase 15)

A small app that adds **Check tone** to the menu that appears when you select
text, in any app: native WhatsApp, Gmail, Instagram and the rest. Write your
message, select it, tap **Check tone**, and see how it might come across
before you send.

- **Private by build.** The app asks for no permissions at all, so it has no
  internet access: what you write can't leave the phone. It uses no
  libraries. Phone backups don't include it.
- **The same check as the extension, with no AI.** The patterns come from
  `src/analysis/rules.ts`, generated into `app/src/main/assets/rules.tsv` by
  `npm run sync:android`. The Kotlin port (`rules/Rules.kt`) only does what
  the TypeScript does around them, and `RulesTest` checks it gives the same
  answer as the extension for every message in
  `app/src/test/resources/cases.tsv`.
- **What rules can't do.** They catch the worst messages (threats, harsh
  insults, swearing at someone) and almost never flag a fine one, but miss
  most sarcasm and passive-aggression (Plan 15.1: 30% of hurtful messages
  caught, 3.9% of fine ones flagged). They can say why, not write a rewrite.
- **Counts, on the phone only.** The app counts checks, flags and rewrites
  used, and shows them when you open it. That's what decides whether the
  keyboard (15.5) is worth building. Nothing is sent anywhere.

## Build and run

This machine had no Java or Android SDK, so the app hasn't been built yet.

1. Install [Android Studio](https://developer.android.com/studio) (it brings
   Java and the Android SDK).
2. **File → Open** this `android/` folder. Studio downloads Gradle 8.9 (see
   `gradle/wrapper/gradle-wrapper.properties`) and the Android plugin. If it
   offers to update the plugin or Kotlin versions, that's fine.
3. Run the unit tests: right-click `app/src/test` → **Run tests**, or
   `./gradlew test` once Studio has made the wrapper. `RulesTest` must pass:
   if it doesn't, the Kotlin and TypeScript rules disagree.
4. Run on a phone or emulator (Android 10 or newer). Open WhatsApp or Gmail,
   type a message, select it, and pick **Check tone** (it may be under ⋮).

After changing the rules in the extension, run `npm run sync:android` and
commit the two generated files; a unit test in the extension fails while
they're stale.

## Still to do (Plan 15.3–15.6)

- **Check on a real phone** that WhatsApp's and Gmail's compose boxes show
  **Check tone** and accept the replaced text (15.2).
- **An AI on the phone**, behind the `ToneChecker` interface, falling back to
  the rules: Gemini Nano through ML Kit's Prompt API where the phone has it,
  then a small Gemma model through LiteRT-LM. Both run on the phone, so the
  default build stays without internet access. Not written yet: their APIs
  are new enough that they need building against to get right.
- **The cloud check** as a separate build that asks for internet access, off
  unless the user turns it on.
- **The keyboard** (15.5), only if people use Check tone.
