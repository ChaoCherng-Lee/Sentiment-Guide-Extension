package app.sentimentguide.ai

import app.sentimentguide.rules.Rules
import app.sentimentguide.rules.Tone
import java.io.File
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AiCheckerTest {
    private val prompts = Prompts.parse(File("src/main/assets/prompts.txt").readText())
    private val rules = Rules.parse(File("src/main/assets/rules.tsv").readText())

    /** Answers the verdict, then the advice, and remembers what it was asked. */
    private class FakeModel(private vararg val answers: String) : OnPhoneModel {
        val asked = mutableListOf<Pair<String, String>>()
        override suspend fun state() = ModelState.READY
        override suspend fun generate(system: String, user: String, maxTokens: Int): String {
            asked += system to user
            val answer = answers.getOrElse(asked.size - 1) { throw IllegalStateException("asked too often") }
            if (answer == "THROW") throw RuntimeException("model failed")
            return answer
        }
    }

    private fun checker(model: OnPhoneModel) = AiChecker(model, prompts, rules)

    @Test
    fun greenAsksOnce() = runTest {
        val model = FakeModel("""{"tone":"green","confidence":0.9,"flagged_phrase":""}""")
        val result = checker(model).check("see you at 6", email = false)
        assertEquals(Tone.GREEN, result.verdict.tone)
        assertEquals(1, model.asked.size)
        assertEquals(prompts.verdictSystem, model.asked[0].first)
        assertTrue(model.asked[0].second.endsWith("\"\"\"\nsee you at 6\n\"\"\""))
    }

    @Test
    fun aFlagGetsAdviceAndRewrites() = runTest {
        val model = FakeModel(
            "```json\n{\"tone\":\"yellow\",\"confidence\":0.8,\"flagged_phrase\":\"so lazy\"}\n```",
            """{"label":"A little sharp","category":"insult","explanation":"It might sting.","suggestion":"can you help out more?","alternatives":["can you help out more?","I could use a hand","I could use a HAND","you're so lazy"]}""",
        )
        val result = checker(model).check("you're so lazy", email = false)
        assertEquals(Tone.YELLOW, result.verdict.tone)
        assertEquals("so lazy", result.verdict.flaggedPhrase)
        assertEquals("A little sharp", result.verdict.label)
        assertEquals("insult", result.verdict.category)
        assertEquals(listOf("can you help out more?", "I could use a hand"), result.rewrites)
        assertTrue(model.asked[1].first.endsWith("Slang, abbreviations and emoji are fine."))
        assertTrue(model.asked[1].second.startsWith("This message was flagged yellow (might come across badly) because of \"so lazy\""))
    }

    @Test
    fun emailIsFormal() = runTest {
        val model = FakeModel(
            """{"tone":"red","confidence":0.9,"flagged_phrase":"idiot"}""",
            """{"label":"Harsh","category":"made_up","explanation":"","suggestion":"Please check again."}""",
        )
        val result = checker(model).check("you idiot", email = true)
        assertTrue(model.asked[0].second.contains("This is an email"))
        assertTrue(model.asked[1].first.contains("Suggestion style: FORMAL"))
        assertEquals("other", result.verdict.category)
        assertEquals(listOf("Please check again."), result.rewrites)
    }

    @Test
    fun aPhraseThatIsntInTheMessageIsDropped() = runTest {
        val model = FakeModel(
            """{"tone":"yellow","confidence":0.8,"flagged_phrase":"you are lazy"}""",
            """{"label":"","suggestion":"you're so lazy"}""",
        )
        val result = checker(model).check("you're so lazy", email = false)
        assertEquals("", result.verdict.flaggedPhrase)
        // No label from the model: a plain one. A "rewrite" that is the message isn't one.
        assertEquals(AiChecker.YELLOW_LABEL, result.verdict.label)
        assertTrue(result.rewrites.isEmpty())
    }

    @Test
    fun unknownTonesAreGreen() = runTest {
        val result = checker(FakeModel("""{"tone":"purple","flagged_phrase":"x"}""")).check("hello", email = false)
        assertEquals(Tone.GREEN, result.verdict.tone)
        assertEquals("", result.verdict.flaggedPhrase)
    }

    @Test
    fun selfHarmIsRedWhateverTheModelSays() = runTest {
        val model = FakeModel("""{"tone":"green","confidence":0.9,"flagged_phrase":""}""")
        val result = checker(model).check("kys lol /j", email = false)
        assertEquals(Tone.RED, result.verdict.tone)
        assertEquals("kys", result.verdict.flaggedPhrase)
        assertEquals(1, model.asked.size)
    }

    @Test
    fun noAdviceStillFlags() = runTest {
        val model = FakeModel("""{"tone":"red","confidence":0.9,"flagged_phrase":"loser"}""", "THROW")
        val result = checker(model).check("ur a loser", email = false)
        assertEquals(Tone.RED, result.verdict.tone)
        assertEquals(AiChecker.RED_LABEL, result.verdict.label)
        assertTrue(result.rewrites.isEmpty())
    }

    @Test(expected = IllegalArgumentException::class)
    fun notJsonThrowsSoTheRulesAreUsed() = runTest {
        checker(FakeModel("I think this message is fine.")).check("hello", email = false)
    }

    @Test
    fun confidenceIsKeptInRange() {
        val v = AiChecker.validateVerdict(AiChecker.json("""{"tone":"red","confidence":7,"flagged_phrase":"X"}"""), "x y")
        assertEquals(1.0, v.confidence, 0.0)
        assertEquals("X", v.flaggedPhrase)
        assertFalse(AiChecker.validateVerdict(AiChecker.json("""{"tone":"red"}"""), "x").confidence < 1.0)
    }
}
