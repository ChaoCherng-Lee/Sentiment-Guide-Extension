package app.sentimentguide.ai

import app.sentimentguide.rules.Tone
import java.io.File
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The phone must ask the AI exactly what the extension asks it:
 * prompt-cases.jsonl is what prompts.ts built for each message (npm run sync:android).
 */
class PromptsTest {
    private val prompts = Prompts.parse(File("src/main/assets/prompts.txt").readText())
    private val cases = javaClass.getResource("/prompt-cases.jsonl")!!.readText().lines()
        .filter { it.isNotBlank() }
        .map { JSONObject(it) }

    @Test
    fun sameVerdictMessagesAsTheExtension() {
        val wrong = cases.filter { c ->
            prompts.verdictUser(c.getString("text"), c.getBoolean("email")) != c.getString("verdict")
        }.map { c -> "${c.getString("text")} (email ${c.getBoolean("email")}):\n${prompts.verdictUser(c.getString("text"), c.getBoolean("email"))}\n--- expected:\n${c.getString("verdict")}" }
        assertEquals(wrong.joinToString("\n\n"), 0, wrong.size)
    }

    @Test
    fun sameAdviceMessagesAsTheExtension() {
        for (c in cases) {
            val text = c.getString("text")
            val flag = c.getJSONObject("flag")
            val tone = if (flag.getString("tone") == "red") Tone.RED else Tone.YELLOW
            val style = if (c.getBoolean("email")) Style.FORMAL else Style.CASUAL
            assertEquals(text, c.getString("advice"), prompts.adviceUser(text, tone, flag.getString("phrase")))
            assertEquals(text, c.getString("advice_system"), prompts.adviceSystem(text, style))
        }
    }

    @Test
    fun theCasesCoverTagsEmojiAndEmail() {
        val all = cases.joinToString("\n") { it.getString("verdict") }
        assertTrue(all.contains("tone tags"))
        assertTrue(all.contains("How the emoji in this message are often read"))
        assertTrue(all.contains("This is an email"))
        assertTrue(cases.any { it.getJSONObject("flag").getString("phrase").isEmpty() })
    }

    @Test
    fun graphemesKeepEmojiWhole() {
        assertEquals(listOf("👍🏽", " ", "a"), Graphemes.split("👍🏽 a"))
        assertEquals(listOf("🤦‍♀️"), Graphemes.split("🤦‍♀️"))
        assertEquals(listOf("🇬🇧", "🇫🇷"), Graphemes.split("🇬🇧🇫🇷"))
        assertEquals(listOf("❤️", "!"), Graphemes.split("❤️!"))
    }
}
