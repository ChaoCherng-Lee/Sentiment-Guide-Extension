# Sentiment Guide for Android (Plan Phase 15)

A small app that adds **Check tone** to the menu that appears when you select
text. Write your message, select it, tap **Check tone** (it may be under ⋮),
and see how it might come across before you send. Tap a rewrite and it
replaces what you selected; if the app only let us read the text, the rewrite
is copied instead.

- **Private by build.** The app has no internet access: what you write can't
  leave the phone. ML Kit asks for `INTERNET`, so the manifest removes it, and
  the build fails if the final app has it. Phone backups don't include the
  app's data.
- **Gemini Nano where the phone has it** (Pixel 10, Galaxy S26 and others).
  It runs in Android's AICore service, on the phone, through ML Kit's Prompt
  API, with the extension's own prompts: a verdict first, then for a flag a
  label, an explanation and up to 3 rewrites. Gmail and Outlook are judged as
  email and rewritten formally, as on the desktop. The launcher screen says
  whether the phone has it, and can ask Android to download it.
- **The same rules as the extension otherwise**, and whenever Nano fails or
  takes over 30 s. They catch the worst messages (threats, harsh insults,
  swearing at someone) and almost never flag a fine one, but miss most
  sarcasm and passive-aggression (Plan 15.1: 30% of hurtful messages caught,
  3.9% of fine ones flagged). They can say why, not write a rewrite.
- **Counts, on the phone only.** The app counts checks, flags and rewrites
  used, and shows them when you open it. That's what decides whether the
  keyboard (15.5) is worth building. Nothing is sent anywhere.

## Where Check tone shows up

- **WhatsApp (tried on a real phone): yes**, once it's switched on. Some
  phones add **Manage apps** to the text menu, a list of the apps allowed
  in it: Check tone may be listed there but off. Switch it on, select the
  text again, and it's in the menu (or under ⋮).
- **Chrome: yes** (on the emulator).
- **Gmail, Google Messages, Contacts, Docs: no** on the emulator. Since
  Android 11, an app's text menu lists only the apps it has declared it
  wants to see, and these declare nothing for text actions. Nothing in this
  app can change that; see Plan 15.2. Gmail on a real phone is untried.

## Shared with the extension

`npm run sync:android` (in the repository root) writes:

| File | From |
|------|------|
| `app/src/main/assets/rules.tsv` | the rules' patterns, `src/analysis/rules.ts` |
| `app/src/main/assets/prompts.txt` | the AI instructions, tone tags and emoji notes, `src/analysis/prompts.ts` |
| `app/src/test/resources/cases.tsv` | 52 messages and what the TypeScript rules say |
| `app/src/test/resources/prompt-cases.jsonl` | 38 messages and the prompts TypeScript builds for them |

`RulesTest` and `PromptsTest` fail if the Kotlin side answers or asks
differently. After changing the rules or prompts in the extension, run the
sync and commit the files; a unit test in the extension fails while they're
stale.

## Build and test

You need Java 17 and the Android SDK. Android Studio brings both (open this
`android/` folder). Without Studio, on a Mac:

```bash
brew install openjdk@17 && brew install --cask android-commandlinetools
```

```bash
sdkmanager "platform-tools" "platforms;android-35" "build-tools;35.0.0"
```

Then, in `android/` (with `JAVA_HOME` pointing at Java 17 and `sdk.dir` in
`local.properties`):

```bash
./gradlew testDebugUnitTest assembleDebug
```

```bash
./gradlew connectedDebugAndroidTest
```

The first runs the unit tests (rules, prompts, the AI checker with a fake
model) and builds `app/build/outputs/apk/debug/app-debug.apk`. The second
needs a phone or emulator connected and runs `CheckToneTest`: the sheet with
the rules, with a fake Nano, rewrites replacing or copied, and the launcher
screen. CI runs both.

## Still to do

- **Try it on a real phone**: WhatsApp's compose box, and Gemini Nano on a
  phone that has it (the emulator has no AICore, so Nano is tested only with
  a fake). Then measure Nano on the eval set (Plan 15.3).
- **Gemma through LiteRT-LM** for phones without Nano, and **the cloud
  check**: both need a download or a connection, so a separate, opt-in build.
- **The keyboard** (15.5): the way into apps whose text menu can't see Check
  tone, and the automatic check.
