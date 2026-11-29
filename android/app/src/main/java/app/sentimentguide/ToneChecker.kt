package app.sentimentguide

import android.content.res.AssetManager
import app.sentimentguide.rules.Rules
import app.sentimentguide.rules.Verdict

/** What a check gives back. `rewrites` is empty when the checker can't write them (rules). */
data class CheckResult(val verdict: Verdict, val rewrites: List<String> = emptyList())

/**
 * Where a message is checked, best first (Plan 15.3):
 *  1. rules (this file): instant, offline, every phone
 *  2. Gemini Nano through ML Kit's Prompt API, on phones that have it
 *  3. a small Gemma model through LiteRT-LM, for other recent phones
 *  4. the cloud check, only if the user turns it on (a separate build: the
 *     default one has no internet permission, Plan 15.4)
 * Only 1 is built so far. 2–4 plug in here and fall back to the rules.
 */
interface ToneChecker {
    fun check(text: String): CheckResult
}

class RulesChecker(private val rules: Rules) : ToneChecker {
    override fun check(text: String) = CheckResult(rules.check(text))

    companion object {
        fun from(assets: AssetManager) =
            RulesChecker(Rules.parse(assets.open("rules.tsv").bufferedReader().use { it.readText() }))
    }
}
