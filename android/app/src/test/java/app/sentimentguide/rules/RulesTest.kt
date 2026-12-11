package app.sentimentguide.rules

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Kotlin rules must answer exactly as the extension's TypeScript rules:
 * cases.tsv is what TypeScript said for each message (npm run sync:android).
 */
class RulesTest {
    private val rules = Rules.parse(File("src/main/assets/rules.tsv").readText())

    @Test
    fun sameAnswersAsTheExtension() {
        val cases = javaClass.getResource("/cases.tsv")!!.readText().lineSequence()
            .filter { it.isNotBlank() && !it.startsWith("#") }
            .map { it.split("\t") }
            .toList()
        val wrong = cases.mapNotNull { (tone, phrase, text) ->
            val v = rules.check(text)
            val got = v.tone.name.lowercase()
            if (got == tone && v.flaggedPhrase == phrase) null else "\"$text\": expected $tone \"$phrase\", got $got \"${v.flaggedPhrase}\""
        }
        assertEquals("Different from the extension:\n" + wrong.joinToString("\n"), 0, wrong.size)
    }

    @Test
    fun gentleOnlyFlagsRed() {
        assertEquals(Tone.GREEN, rules.check("yeah right", gentle = true).tone)
        assertEquals(Tone.RED, rules.check("fuck you", gentle = true).tone)
    }

    @Test
    fun aFlagSaysWhy() {
        val v = rules.check("thanks for nothing")
        assertEquals("sarcasm", v.category)
        assertTrue(v.explanation.isNotEmpty())
    }
}
