package app.sentimentguide

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import app.sentimentguide.rules.Tone

/**
 * "Check tone" in the menu that appears when you select text (Plan 15.2).
 * WhatsApp, Gmail and other apps hand over the selected text
 * (Intent.ACTION_PROCESS_TEXT); picking a rewrite hands one back, and the app
 * puts it in place of the selection. Nothing leaves the phone.
 */
class CheckToneActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.sheet_check)

        val text = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString().orEmpty()
        val readOnly = intent.getBooleanExtra(Intent.EXTRA_PROCESS_TEXT_READONLY, false)
        val result = RulesChecker.from(assets).check(text)
        val verdict = result.verdict
        Usage(this).checked(verdict.tone != Tone.GREEN)

        val dot = findViewById<View>(R.id.dot)
        val title = findViewById<TextView>(R.id.title)
        val explanation = findViewById<TextView>(R.id.explanation)
        val phrase = findViewById<TextView>(R.id.phrase)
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
            phrase.text = getString(R.string.flagged_phrase, verdict.flaggedPhrase)
        }

        // Rewrites, when the checker can write them (not the rules: Plan 15.3)
        val rewrites = findViewById<LinearLayout>(R.id.rewrites)
        for (rewrite in result.rewrites) {
            rewrites.addView(Button(this).apply {
                this.text = rewrite
                isAllCaps = false
                setOnClickListener { useRewrite(rewrite, readOnly) }
            })
        }
        findViewById<TextView>(R.id.noRewrites).visibility =
            if (verdict.tone != Tone.GREEN && result.rewrites.isEmpty()) View.VISIBLE else View.GONE

        findViewById<Button>(R.id.done).setOnClickListener {
            // Leaves the selected text as it was
            setResult(RESULT_CANCELED)
            finish()
        }
    }

    private fun useRewrite(rewrite: String, readOnly: Boolean) {
        Usage(this).tookRewrite()
        if (readOnly) {
            // The app only let us read the text: copy it instead
            getSystemService(ClipboardManager::class.java)
                .setPrimaryClip(ClipData.newPlainText(getString(R.string.app_name), rewrite))
            setResult(RESULT_CANCELED)
        } else {
            setResult(RESULT_OK, Intent().putExtra(Intent.EXTRA_PROCESS_TEXT, rewrite))
        }
        finish()
    }
}
