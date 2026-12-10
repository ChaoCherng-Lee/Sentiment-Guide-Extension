package app.sentimentguide

import android.app.Activity
import android.content.ClipboardManager
import android.content.Intent
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.sentimentguide.ai.GeminiNano
import app.sentimentguide.ai.ModelState
import app.sentimentguide.ai.OnPhoneModel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Check tone as another app opens it: the selected text in, the sheet, and
 * the chosen rewrite back out (Plan 15.2). On an emulator there's no Gemini
 * Nano, so the real model must report itself missing and the rules answer;
 * a fake model stands in for a phone that has it.
 */
@RunWith(AndroidJUnit4::class)
class CheckToneTest {
    private val context = ApplicationProvider.getApplicationContext<android.content.Context>()

    private class FakeNano(private val state: ModelState, private vararg val answers: String) : OnPhoneModel {
        var calls = 0
        override suspend fun state() = state
        override suspend fun generate(system: String, user: String, maxTokens: Int): String {
            val a = answers[calls++]
            if (a == "THROW") throw RuntimeException("AICore busy")
            return a
        }
    }

    @After
    fun realModelAgain() {
        CheckToneActivity.modelFactory = { GeminiNano() }
    }

    private fun intent(text: String, readOnly: Boolean = false) =
        Intent(context, CheckToneActivity::class.java)
            .setAction(Intent.ACTION_PROCESS_TEXT)
            .setType("text/plain")
            .putExtra(Intent.EXTRA_PROCESS_TEXT, text)
            .putExtra(Intent.EXTRA_PROCESS_TEXT_READONLY, readOnly)

    /** Waits until the sheet has stopped checking, then reads it. */
    private fun <T> settled(scenario: ActivityScenario<CheckToneActivity>, read: (CheckToneActivity) -> T): T {
        val checking = context.getString(R.string.checking)
        val until = System.currentTimeMillis() + 20_000
        while (System.currentTimeMillis() < until) {
            var done = false
            scenario.onActivity { done = it.findViewById<TextView>(R.id.title).text != checking }
            if (done) break
            Thread.sleep(100)
        }
        var out: T? = null
        scenario.onActivity { out = read(it) }
        return out!!
    }

    /**
     * For a sheet that finishes itself: ActivityScenario.close() would then
     * wait 45 s for a lifecycle event that has already happened.
     */
    private fun finishing(s: ActivityScenario<CheckToneActivity>, body: (ActivityScenario<CheckToneActivity>) -> Unit) = body(s)

    private fun CheckToneActivity.text(id: Int) = findViewById<TextView>(id).text.toString()
    private fun CheckToneActivity.rewrites() =
        findViewById<LinearLayout>(R.id.rewrites).let { l -> (0 until l.childCount).map { (l.getChildAt(it) as Button).text.toString() } }

    @Test
    fun withoutNanoTheRulesFlagSwearing() {
        ActivityScenario.launch<CheckToneActivity>(intent("just fuck off already")).use { s ->
            settled(s) { a ->
                assertEquals("Swearing at them", a.text(R.id.title))
                assertEquals("“fuck off”", a.text(R.id.phrase))
                assertEquals(context.getString(R.string.by_rules), a.text(R.id.source))
                assertEquals(View.VISIBLE, a.findViewById<View>(R.id.noRewrites).visibility)
                assertTrue(a.rewrites().isEmpty())
            }
        }
    }

    @Test
    fun aFineMessageLooksFine() {
        ActivityScenario.launch<CheckToneActivity>(intent("see you at 6")).use { s ->
            settled(s) { a ->
                assertEquals(context.getString(R.string.looks_fine), a.text(R.id.title))
                assertEquals(View.GONE, a.findViewById<View>(R.id.noRewrites).visibility)
            }
        }
    }

    @Test
    fun nothingSelected() {
        ActivityScenario.launch<CheckToneActivity>(intent("  ")).use { s ->
            settled(s) { a -> assertEquals(context.getString(R.string.nothing_selected), a.text(R.id.explanation)) }
        }
    }

    @Test
    fun withNanoTheRewriteReplacesTheSelection() {
        CheckToneActivity.modelFactory = {
            FakeNano(
                ModelState.READY,
                """{"tone":"yellow","confidence":0.8,"flagged_phrase":"so lazy"}""",
                """{"label":"A little sharp","category":"insult","explanation":"It might sting.","suggestion":"could you help out more?","alternatives":["I could use a hand"]}""",
            )
        }
        finishing(ActivityScenario.launchActivityForResult(intent("you're so lazy"))) { s ->
            settled(s) { a ->
                assertEquals("A little sharp", a.text(R.id.title))
                assertEquals("It might sting.", a.text(R.id.explanation))
                assertEquals(context.getString(R.string.by_ai), a.text(R.id.source))
                assertEquals(listOf("could you help out more?", "I could use a hand"), a.rewrites())
                (a.findViewById<LinearLayout>(R.id.rewrites).getChildAt(1) as Button).performClick()
            }
            val result = s.result
            assertEquals(Activity.RESULT_OK, result.resultCode)
            assertEquals("I could use a hand", result.resultData.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT).toString())
        }
    }

    @Test
    fun aReadOnlySelectionIsCopiedInstead() {
        CheckToneActivity.modelFactory = {
            FakeNano(
                ModelState.READY,
                """{"tone":"red","confidence":0.9,"flagged_phrase":"idiot"}""",
                """{"label":"Name-calling","explanation":"","suggestion":"I think you got this wrong"}""",
            )
        }
        finishing(ActivityScenario.launchActivityForResult(intent("you idiot", readOnly = true))) { s ->
            settled(s) { a -> (a.findViewById<LinearLayout>(R.id.rewrites).getChildAt(0) as Button).performClick() }
            assertEquals(Activity.RESULT_CANCELED, s.result.resultCode)
        }
        // Only the app in front may read the clipboard (Android 10+)
        ActivityScenario.launch(MainActivity::class.java).use { main ->
            var copied: String? = null
            val until = System.currentTimeMillis() + 5_000
            while (copied == null && System.currentTimeMillis() < until) {
                main.onActivity { a ->
                    if (a.hasWindowFocus()) {
                        copied = a.getSystemService(ClipboardManager::class.java).primaryClip?.getItemAt(0)?.text?.toString()
                    }
                }
                Thread.sleep(100)
            }
            assertEquals("I think you got this wrong", copied)
        }
    }

    @Test
    fun whenNanoFailsTheRulesAnswer() {
        CheckToneActivity.modelFactory = { FakeNano(ModelState.READY, "THROW") }
        ActivityScenario.launch<CheckToneActivity>(intent("you're a worthless piece of trash")).use { s ->
            settled(s) { a ->
                assertEquals("A harsh insult", a.text(R.id.title))
                assertEquals(context.getString(R.string.ai_failed), a.text(R.id.source))
            }
        }
    }

    @Test
    fun keepMineLeavesTheTextAlone() {
        finishing(ActivityScenario.launchActivityForResult(intent("fuck you"))) { s ->
            settled(s) { a -> a.findViewById<Button>(R.id.done).performClick() }
            assertEquals(Activity.RESULT_CANCELED, s.result.resultCode)
        }
    }

    @Test
    fun theLauncherScreenSaysTheAiIsntHere() {
        ActivityScenario.launch(MainActivity::class.java).use { s ->
            val unavailable = context.getString(R.string.ai_state_unavailable)
            val until = System.currentTimeMillis() + 20_000
            var shown = ""
            while (System.currentTimeMillis() < until && shown != unavailable) {
                s.onActivity { shown = it.findViewById<TextView>(R.id.aiState).text.toString() }
                Thread.sleep(100)
            }
            assertEquals(unavailable, shown)
        }
    }
}
