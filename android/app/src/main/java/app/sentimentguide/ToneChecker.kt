package app.sentimentguide

import android.content.res.AssetManager
import app.sentimentguide.rules.Rules
import app.sentimentguide.rules.Verdict

/**
 * What a check gives back. `rewrites` is empty when the checker can't write
 * them (rules); `byAi` says whether the phone's AI made it.
 */
data class CheckResult(val verdict: Verdict, val rewrites: List<String> = emptyList(), val byAi: Boolean = false)

/**
 * Where a message is checked, best first (Plan 15.3):
 *  1. Gemini Nano, on phones that have it (ai/GeminiNano.kt, ai/AiChecker.kt)
 *  2. the rules (here): instant, offline, every phone, and the fallback
 *     whenever the AI isn't there or doesn't answer
 * A Gemma model through LiteRT-LM and the cloud check are not built: both
 * need a download or a connection, and this build has no internet access
 * (Plan 15.4).
 */
object Checkers {
    fun rules(assets: AssetManager): Rules =
        Rules.parse(assets.open("rules.tsv").bufferedReader().use { it.readText() })

    fun prompts(assets: AssetManager): app.sentimentguide.ai.Prompts =
        app.sentimentguide.ai.Prompts.parse(assets.open("prompts.txt").bufferedReader().use { it.readText() })
}
