package app.sentimentguide.rules

import java.util.regex.Pattern

/**
 * The no-AI tone check (Plan 15.1), the same as the extension's
 * src/analysis/rules.ts. The patterns come from assets/rules.tsv, generated
 * from the TypeScript by `npm run sync:android`; this file only does what
 * the TypeScript does around them. RulesTest checks both give the same
 * answers (test/resources/cases.tsv).
 */
enum class Tone { GREEN, YELLOW, RED }

data class Verdict(
    val tone: Tone,
    val confidence: Double,
    /** The words that matched, verbatim from the message; "" when green */
    val flaggedPhrase: String,
    val label: String = "",
    val explanation: String = "",
    val category: String = "",
)

class Rules private constructor(
    private val rules: List<Rule>,
    private val shouting: Rule,
    private val selfHarm: Rule,
    private val laughter: Pattern,
    private val jokingTag: Pattern,
    private val capsWord: Pattern,
    private val aimed: Pattern,
    private val happy: Pattern,
    private val redConfidence: Double,
    private val yellowConfidence: Double,
) {
    private class Rule(
        val tone: Tone,
        val category: String,
        val label: String,
        val explanation: String,
        val pattern: Pattern?,
    )

    private class Match(val rule: Rule, val phrase: String)

    /** The most serious rule the message breaks, or null. Red rules come first in the file. */
    private fun match(text: String): Match? {
        for (rule in rules) {
            val m = rule.pattern!!.matcher(text)
            if (m.find()) return Match(rule, m.group().trim())
        }
        if (isShouting(text)) return Match(shouting, text.trim())
        return null
    }

    /** Mostly capitals, aimed at them, and not happy shouting ("HAPPY BIRTHDAY!!") */
    private fun isShouting(text: String): Boolean {
        val letters = text.codePoints().filter { Character.isLetter(it) }.count()
        if (letters < 8) return false
        val upper = text.codePoints().filter { Character.isUpperCase(it) }.count()
        var capsWords = 0
        val m = capsWord.matcher(text)
        while (m.find()) capsWords++
        return upper.toDouble() / letters >= 0.7 && capsWords >= 2 &&
            aimed.matcher(text).find() && !happy.matcher(text).find()
    }

    /**
     * The check, as rulesVerdict() in TypeScript with no chat context:
     * laughter or a joking tone tag makes it one step softer, Gentle lets
     * rules' yellows through, and telling someone to hurt themselves is red.
     */
    fun check(text: String, gentle: Boolean = false): Verdict {
        var verdict = raw(text)
        if (gentle && verdict.tone == Tone.YELLOW && verdict.confidence < GENTLE_MIN_YELLOW_CONFIDENCE) {
            verdict = Verdict(Tone.GREEN, verdict.confidence, "")
        }
        return selfHarm(text, verdict.confidence) ?: verdict
    }

    /**
     * Telling someone to hurt themselves is red, whatever else was decided:
     * applied last to the AI's verdict too (applySelfHarmRule in tone.ts).
     */
    fun selfHarm(text: String, confidence: Double = 0.0): Verdict? {
        val m = selfHarm.pattern!!.matcher(text)
        if (!m.find()) return null
        return Verdict(
            Tone.RED, maxOf(confidence, 0.95), m.group(1) ?: m.group(2),
            selfHarm.label, selfHarm.explanation, selfHarm.category,
        )
    }

    private fun raw(text: String): Verdict {
        val match = match(text) ?: return Verdict(Tone.GREEN, GREEN_CONFIDENCE, "")
        var tone = match.rule.tone
        val joking = laughter.matcher(text).find() || jokingTag.matcher(text).find()
        if (joking) tone = if (tone == Tone.RED) Tone.YELLOW else Tone.GREEN
        if (tone == Tone.GREEN) return Verdict(Tone.GREEN, GREEN_CONFIDENCE, "")
        val confidence = if (tone == Tone.RED) redConfidence else yellowConfidence
        return Verdict(tone, confidence, match.phrase, match.rule.label, match.rule.explanation, match.rule.category)
    }

    companion object {
        const val GREEN_CONFIDENCE = 0.6
        /** Same as the extension's Gentle setting */
        const val GENTLE_MIN_YELLOW_CONFIDENCE = 0.85

        /** JavaScript's "i" flag; "u" needs nothing extra in Java, which works in code points already */
        private fun compile(source: String, flags: String): Pattern =
            Pattern.compile(source, if ('i' in flags) Pattern.CASE_INSENSITIVE or Pattern.UNICODE_CASE else 0)

        private fun tone(s: String) = when (s) {
            "red" -> Tone.RED
            "yellow" -> Tone.YELLOW
            else -> Tone.GREEN
        }

        /** Reads rules.tsv: kind, tone, category, label, explanation, pattern, flags. */
        fun parse(tsv: String): Rules {
            val rules = mutableListOf<Rule>()
            val patterns = mutableMapOf<String, Pattern>()
            var shouting: Rule? = null
            var selfHarm: Rule? = null
            var red = 0.9
            var yellow = 0.75
            for (line in tsv.lineSequence()) {
                if (line.isBlank() || line.startsWith("#")) continue
                val f = line.split("\t")
                require(f.size == 7) { "rules.tsv: expected 7 fields, got ${f.size}: $line" }
                val (kind, toneText, category, label, explanation) = f
                val source = f[5]
                val flags = f[6]
                when (kind) {
                    "rule" -> rules += Rule(tone(toneText), category, label, explanation, compile(source, flags))
                    "shouting" -> shouting = Rule(tone(toneText), category, label, explanation, null)
                    "self_harm" -> selfHarm = Rule(tone(toneText), category, label, explanation, compile(source, flags))
                    "confidence" -> if (toneText == "red") red = source.toDouble() else yellow = source.toDouble()
                    else -> patterns[kind] = compile(source, flags)
                }
            }
            fun need(kind: String) = requireNotNull(patterns[kind]) { "rules.tsv has no $kind" }
            return Rules(
                rules, requireNotNull(shouting), requireNotNull(selfHarm),
                need("laughter"), need("joking_tag"), need("shout_caps_word"), need("shout_aimed"), need("shout_happy"),
                red, yellow,
            )
        }
    }
}
