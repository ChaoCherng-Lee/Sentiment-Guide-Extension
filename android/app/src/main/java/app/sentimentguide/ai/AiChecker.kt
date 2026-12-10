package app.sentimentguide.ai

import app.sentimentguide.CheckResult
import app.sentimentguide.rules.Rules
import app.sentimentguide.rules.Tone
import app.sentimentguide.rules.Verdict
import org.json.JSONArray
import org.json.JSONObject

/** Whether the phone's own AI can be used now. */
enum class ModelState { READY, DOWNLOADABLE, DOWNLOADING, UNAVAILABLE }

/** A model that runs on the phone. GeminiNano is the real one; tests use a fake. */
interface OnPhoneModel {
    suspend fun state(): ModelState
    /** The model's answer to `user`, following `system`, in at most about `maxTokens`. */
    suspend fun generate(system: String, user: String, maxTokens: Int): String
}

/**
 * The extension's two-step AI check (src/analysis/tone.ts) on the phone: a
 * short verdict for every message, then advice (label, explanation and
 * rewrites) only for flagged ones. Nothing the model says is trusted: the
 * answers are checked as schema.ts checks them, and the self-harm rule has
 * the last word.
 */
class AiChecker(private val model: OnPhoneModel, private val prompts: Prompts, private val rules: Rules) {

    /** Throws if the model fails or answers with something that isn't JSON. */
    suspend fun check(text: String, email: Boolean): CheckResult {
        val raw = json(model.generate(prompts.verdictSystem, prompts.verdictUser(text, email), VERDICT_TOKENS))
        val first = validateVerdict(raw, text)
        rules.selfHarm(text, first.confidence)?.let { return CheckResult(it) }
        if (first.tone == Tone.GREEN) return CheckResult(first)

        val style = if (email) Style.FORMAL else Style.CASUAL
        val advice = try {
            json(model.generate(prompts.adviceSystem(text, style), prompts.adviceUser(text, first.tone, first.flaggedPhrase), ADVICE_TOKENS))
        } catch (e: Exception) {
            // The verdict stands without advice: say so plainly, with no rewrite
            if (e is kotlinx.coroutines.CancellationException) throw e
            JSONObject()
        }
        val label = str(advice.opt("label"), 60).ifEmpty { if (first.tone == Tone.RED) RED_LABEL else YELLOW_LABEL }
        val category = str(advice.opt("category"), 40).takeIf { it in CATEGORIES } ?: "other"
        val explanation = str(advice.opt("explanation"), 300)
        var suggestion = str(advice.opt("suggestion"), 400)
        if (suggestion == text.trim()) suggestion = ""
        val rewrites = if (suggestion.isEmpty()) emptyList() else listOf(suggestion) + alternatives(advice.opt("alternatives"), text, suggestion)
        return CheckResult(first.copy(label = label, explanation = explanation, category = category), rewrites)
    }

    companion object {
        const val VERDICT_TOKENS = 80
        const val ADVICE_TOKENS = 320
        const val MAX_ALTERNATIVES = 2
        const val RED_LABEL = "Likely to hurt"
        const val YELLOW_LABEL = "Might come across badly"
        val CATEGORIES = setOf("insult", "mean_joke", "sarcasm", "dismissive", "harsh_tone", "threat", "exclusion", "other")

        /** The JSON object in a model's answer, even with a ```json fence or words around it. */
        fun json(answer: String): JSONObject {
            val start = answer.indexOf('{')
            val end = answer.lastIndexOf('}')
            if (start < 0 || end < start) throw IllegalArgumentException("reply was not JSON")
            return JSONObject(answer.substring(start, end + 1))
        }

        private fun str(v: Any?, max: Int) = (if (v is String) v.trim() else "").take(max)

        /**
         * As validateVerdict() in schema.ts: unknown tones are green, and the
         * flagged phrase must be in the message, or it's dropped.
         */
        fun validateVerdict(raw: JSONObject, message: String): Verdict {
            val tone = when (raw.opt("tone")) {
                "red" -> Tone.RED
                "yellow" -> Tone.YELLOW
                else -> Tone.GREEN
            }
            val c = raw.opt("confidence")
            val confidence = if (c is Number && c.toDouble().isFinite()) c.toDouble().coerceIn(0.0, 1.0) else 1.0
            var phrase = if (tone == Tone.GREEN) "" else str(raw.opt("flagged_phrase"), 100)
            if (phrase.isNotEmpty() && !message.lowercase().contains(phrase.lowercase())) phrase = ""
            return Verdict(tone, confidence, phrase)
        }

        /** As validateAlternatives(): real text, not the message or the first rewrite again, no repeats. */
        fun alternatives(raw: Any?, message: String, suggestion: String): List<String> {
            if (raw !is JSONArray || suggestion.isEmpty()) return emptyList()
            val seen = mutableSetOf(message.trim().lowercase(), suggestion.lowercase())
            val out = mutableListOf<String>()
            for (i in 0 until raw.length()) {
                val text = str(raw.opt(i), 400)
                if (text.isEmpty() || !seen.add(text.lowercase())) continue
                out += text
                if (out.size == MAX_ALTERNATIVES) break
            }
            return out
        }
    }
}
