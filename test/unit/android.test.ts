// The Android app (Plan 15): what can be checked without building it.
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { CASES_FILE, RULES_FILE, SHARED_MESSAGES, casesTsv, rulesTsv } from "../../scripts/android-rules"
import { RULES } from "../../src/analysis/rules"

const MANIFEST = readFileSync("android/app/src/main/AndroidManifest.xml", "utf8")
const GRADLE = readFileSync("android/app/build.gradle.kts", "utf8")

describe("android: same rules as the extension", () => {
  it("rules.tsv and cases.tsv are up to date (run npm run sync:android)", () => {
    expect(readFileSync(RULES_FILE, "utf8")).toBe(rulesTsv())
    expect(readFileSync(CASES_FILE, "utf8")).toBe(casesTsv())
  })
  it("every rule is in the file, in order", () => {
    const rows = rulesTsv().split("\n").filter(l => l.startsWith("rule\t"))
    expect(rows.map(r => r.split("\t")[5])).toEqual(RULES.map(r => r.pattern.source))
  })
  it("the shared cases cover green, yellow and red", () => {
    const tones = new Set(casesTsv().split("\n").filter(l => l && !l.startsWith("#")).map(l => l.split("\t")[0]))
    expect([...tones].sort()).toEqual(["green", "red", "yellow"])
    expect(SHARED_MESSAGES.length).toBeGreaterThan(40)
  })
  it("patterns use nothing Java's regular expressions read differently", () => {
    // Java has no /v or /s flags and treats [^] and \k<name> differently; none may appear
    for (const r of RULES) {
      expect(r.pattern.flags.replace(/[iu]/g, "")).toBe("")
      expect(r.pattern.source).not.toMatch(/\[\^\]|\\k<|\(\?<[a-zA-Z]/)
    }
  })
})

describe("android: private by build (Plan 15.4)", () => {
  it("asks for no permissions at all, so it can't reach the internet", () => {
    expect(MANIFEST).not.toMatch(/<uses-permission/)
    expect(MANIFEST).not.toContain("android.permission.INTERNET")
  })
  it("uses no libraries, only tests do", () => {
    const deps = GRADLE.slice(GRADLE.indexOf("dependencies {"))
    expect(deps.match(/^\s*(\w+)\(/gm)!.map(d => d.trim().replace("(", ""))).toEqual(["testImplementation"])
  })
  it("keeps nothing in phone backups", () => {
    expect(MANIFEST).toContain('android:allowBackup="false"')
  })
})

describe("android: Check tone in the text menu (Plan 15.2)", () => {
  it("offers itself for selected text", () => {
    expect(MANIFEST).toContain('<action android:name="android.intent.action.PROCESS_TEXT" />')
    expect(MANIFEST).toContain('<data android:mimeType="text/plain" />')
    expect(MANIFEST).toMatch(/android:name="\.CheckToneActivity"[\s\S]*android:label="@string\/check_tone"/)
  })
})
