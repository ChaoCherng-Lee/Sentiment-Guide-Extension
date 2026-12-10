// The Android app (Plan 15): what can be checked without building it.
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import {
  CASES_FILE, PROMPT_CASES_FILE, PROMPTS_FILE, RULES_FILE, SHARED_MESSAGES, casesTsv, phoneAdviceSystem, promptCasesJsonl, promptsTxt, rulesTsv,
} from "../../scripts/android-rules"
import { RULES } from "../../src/analysis/rules"

const MANIFEST = readFileSync("android/app/src/main/AndroidManifest.xml", "utf8")
const GRADLE = readFileSync("android/app/build.gradle.kts", "utf8")

describe("android: same rules as the extension", () => {
  it("rules.tsv and cases.tsv are up to date (run npm run sync:android)", () => {
    expect(readFileSync(RULES_FILE, "utf8")).toBe(rulesTsv())
    expect(readFileSync(CASES_FILE, "utf8")).toBe(casesTsv())
  })
  it("prompts.txt and prompt-cases.jsonl are up to date (run npm run sync:android)", () => {
    expect(readFileSync(PROMPTS_FILE, "utf8")).toBe(promptsTxt())
    expect(readFileSync(PROMPT_CASES_FILE, "utf8")).toBe(promptCasesJsonl())
  })
  it("the phone's advice asks only for what its sheet shows", () => {
    for (const style of ["casual", "formal", "direct"] as const) {
      const system = phoneAdviceSystem(style)
      expect(system).toContain("- suggestion:")
      expect(system).toContain("- alternatives:")
      expect(system).not.toMatch(/edits|emoji_notes/)
    }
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
  it("removes internet access, which ML Kit asks for, and asks for nothing else", () => {
    const permissions = [...MANIFEST.matchAll(/<uses-permission[^>]*>/g)].map(m => m[0])
    expect(permissions).toHaveLength(2)
    for (const p of permissions) expect(p).toContain('tools:node="remove"')
    expect(permissions.join()).toContain("android.permission.INTERNET")
    expect(permissions.join()).toContain("android.permission.ACCESS_NETWORK_STATE")
  })
  it("the build fails if the final manifest can reach the internet", () => {
    expect(GRADLE).toMatch(/"android\.permission\.INTERNET"[\s\S]*throw GradleException/)
  })
  it("uses only ML Kit's Prompt API and coroutines; the rest is for tests", () => {
    const deps = GRADLE.slice(GRADLE.indexOf("dependencies {"), GRADLE.indexOf("}", GRADLE.indexOf("dependencies {")))
    const shipped = [...deps.matchAll(/^\s*implementation\("([^:]+:[^:]+):/gm)].map(m => m[1])
    expect(shipped).toEqual(["com.google.mlkit:genai-prompt", "org.jetbrains.kotlinx:kotlinx-coroutines-android"])
    for (const line of deps.split("\n").slice(1).filter(l => l.trim())) {
      expect(line.trim()).toMatch(/^(implementation|testImplementation|androidTestImplementation)\(/)
    }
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
