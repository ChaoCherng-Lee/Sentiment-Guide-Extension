package app.sentimentguide

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.util.Log
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import app.sentimentguide.ai.AiChecker
import app.sentimentguide.ai.GeminiNano
import app.sentimentguide.ai.ModelState
import app.sentimentguide.ai.OnPhoneModel
import app.sentimentguide.rules.Tone
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout

/**
 * "Check tone" in the menu that appears when you select text (Plan 15.2).
 * WhatsApp, Gmail and other apps hand over the selected text
 * (Intent.ACTION_PROCESS_TEXT); picking a rewrite hands one back, and the app
 * puts it in place of the selection. Nothing leaves the phone.
 *
 * The phone's AI checks it when there is one (Gemini Nano, Plan 15.3), and
 * the rules otherwise, or when the AI doesn't answer in time.
 */
class CheckToneActivity : Activity() {
    private val scope = MainScope()
    private var model: OnPhoneModel? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.sheet_check)

        val text = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString().orEmpty()
        val readOnly = intent.getBooleanExtra(Intent.EXTRA_PROCESS_TEXT_READONLY, false)
        // Gmail and Outlook hand over email: judged as semi-formal, rewritten formally (as on the desktop)
        val email = callingPackage in EMAIL_APPS
        val rules = Checkers.rules(assets)

        findViewById<Button>(R.id.done).setOnClickListener {
            // Leaves the selected text as it was
            setResult(RESULT_CANCELED)
            finish()
        }

        if (text.isBlank()) {
            show(CheckResult(rules.check(text)), text, readOnly, R.string.by_rules)
            return
        }

        showChecking()
        scope.launch {
            val nano = modelFactory()
            model = nano
            val (result, source) = if (nano.state() == ModelState.READY) {
                try {
                    val ai = AiChecker(nano, Checkers.prompts(assets), rules)
                    withTimeout(AI_TIMEOUT_MS) { ai.check(text, email) }.copy(byAi = true) to R.string.by_ai
                } catch (e: Exception) {
                    if (e is CancellationException && e !is kotlinx.coroutines.TimeoutCancellationException) throw e
                    Log.w(TAG, "on-phone AI failed, using the rules", e)
                    CheckResult(rules.check(text)) to R.string.ai_failed
                }
            } else {
                CheckResult(rules.check(text)) to R.string.by_rules
            }
            Usage(this@CheckToneActivity).checked(result.verdict.tone != Tone.GREEN)
            show(result, text, readOnly, source)
        }
    }

    override fun onDestroy() {
        scope.cancel()
        (model as? GeminiNano)?.close()
        super.onDestroy()
    }

    private fun showChecking() {
        findViewById<View>(R.id.progress).visibility = View.VISIBLE
        findViewById<View>(R.id.dot).visibility = View.GONE
        findViewById<TextView>(R.id.title).setText(R.string.checking)
        findViewById<TextView>(R.id.explanation).setText(R.string.checking_detail)
        findViewById<View>(R.id.phrase).visibility = View.GONE
    }

    private fun show(result: CheckResult, text: String, readOnly: Boolean, source: Int) {
        val verdict = result.verdict
        val dot = findViewById<View>(R.id.dot)
        val title = findViewById<TextView>(R.id.title)
        val explanation = findViewById<TextView>(R.id.explanation)
        val phrase = findViewById<TextView>(R.id.phrase)
        findViewById<View>(R.id.progress).visibility = View.GONE
        dot.visibility = View.VISIBLE
        dot.background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(
                when (verdict.tone) {
                    Tone.RED -> 0xFFDC2626.toInt()
                    Tone.YELLOW -> 0xFFF59E0B.toInt()
                    Tone.GREEN -> 0xFF16A34A.toInt()
                },
            )
        }
        dot.contentDescription = getString(
            when (verdict.tone) {
                Tone.RED -> R.string.tone_red
                Tone.YELLOW -> R.string.tone_yellow
                Tone.GREEN -> R.string.tone_green
            },
        )

        if (verdict.tone == Tone.GREEN) {
            title.setText(R.string.looks_fine)
            explanation.setText(if (text.isBlank()) R.string.nothing_selected else R.string.looks_fine_detail)
            phrase.visibility = View.GONE
        } else {
            title.text = verdict.label
            explanation.text = verdict.explanation
            explanation.visibility = if (verdict.explanation.isEmpty()) View.GONE else View.VISIBLE
            phrase.visibility = if (verdict.flaggedPhrase.isEmpty()) View.GONE else View.VISIBLE
            phrase.text = getString(R.string.flagged_phrase, verdict.flaggedPhrase)
        }

        val rewrites = findViewById<LinearLayout>(R.id.rewrites)
        rewrites.removeAllViews()
        for (rewrite in result.rewrites) {
            rewrites.addView(Button(this).apply {
                this.text = rewrite
                isAllCaps = false
                setOnClickListener { useRewrite(rewrite, readOnly) }
            })
        }
        findViewById<TextView>(R.id.noRewrites).apply {
            setText(if (result.byAi) R.string.no_rewrites_ai else R.string.no_rewrites)
            visibility = if (verdict.tone != Tone.GREEN && result.rewrites.isEmpty()) View.VISIBLE else View.GONE
        }
        findViewById<TextView>(R.id.source).apply {
            setText(source)
            visibility = if (text.isBlank()) View.GONE else View.VISIBLE
        }
    }

    private fun useRewrite(rewrite: String, readOnly: Boolean) {
        Usage(this).tookRewrite()
        if (readOnly) {
            // The app only let us read the text: copy it instead
            copy(this, rewrite)
            setResult(RESULT_CANCELED)
        } else {
            setResult(RESULT_OK, Intent().putExtra(Intent.EXTRA_PROCESS_TEXT, rewrite))
        }
        finish()
    }

    companion object {
        private const val TAG = "SentimentGuide"
        private const val AI_TIMEOUT_MS = 30_000L
        private val EMAIL_APPS = setOf("com.google.android.gm", "com.microsoft.office.outlook")

        /**
         * Puts a rewrite on the clipboard. Tests wrap it: only the app in
         * front may read the clipboard back, and on CI emulators a system
         * dialog often is.
         */
        @JvmStatic
        var copy: (Activity, String) -> Unit = { activity, text ->
            activity.getSystemService(ClipboardManager::class.java)
                .setPrimaryClip(ClipData.newPlainText(activity.getString(R.string.app_name), text))
        }

        /** The phone's AI; instrumented tests swap in a fake. */
        @JvmStatic
        var modelFactory: () -> OnPhoneModel = { GeminiNano() }
    }
}
