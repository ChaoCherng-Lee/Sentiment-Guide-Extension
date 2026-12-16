package app.sentimentguide

import android.app.Activity
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.TextView
import app.sentimentguide.ai.GeminiNano
import app.sentimentguide.ai.ModelState
import com.google.mlkit.genai.common.DownloadStatus
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Opened from the launcher: how to use it, whether the phone's AI is there,
 * and how much it's been used (on this phone only).
 */
class MainActivity : Activity() {
    private val scope = MainScope()
    private var nano: GeminiNano? = null
    private var downloading: Job? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        findViewById<Button>(R.id.aiDownload).setOnClickListener { download() }
    }

    override fun onResume() {
        super.onResume()
        val usage = Usage(this)
        findViewById<TextView>(R.id.usage).text =
            getString(R.string.usage_counts, usage.checks, usage.flags, usage.rewritesTaken)
        if (downloading?.isActive != true) scope.launch { showAiState() }
    }

    override fun onDestroy() {
        scope.cancel()
        nano?.close()
        super.onDestroy()
    }

    private fun model() = nano ?: GeminiNano().also { nano = it }

    private suspend fun showAiState() {
        val state = model().state()
        findViewById<TextView>(R.id.aiState).setText(
            when (state) {
                ModelState.READY -> R.string.ai_state_ready
                ModelState.DOWNLOADABLE -> R.string.ai_state_downloadable
                ModelState.DOWNLOADING -> R.string.ai_state_downloading
                ModelState.UNAVAILABLE -> R.string.ai_state_unavailable
            },
        )
        findViewById<View>(R.id.aiDownload).visibility = if (state == ModelState.DOWNLOADABLE) View.VISIBLE else View.GONE
        // Loaded now, the first check from another app doesn't wait for it
        if (state == ModelState.READY) model().warm()
    }

    /** AICore downloads the model over its own connection; this app only asks and shows progress. */
    private fun download() {
        val label = findViewById<TextView>(R.id.aiState)
        findViewById<View>(R.id.aiDownload).visibility = View.GONE
        label.setText(R.string.ai_state_downloading)
        downloading = scope.launch {
            try {
                model().download().collect { status ->
                    when (status) {
                        is DownloadStatus.DownloadProgress ->
                            label.text = getString(R.string.ai_state_downloading_bytes, status.totalBytesDownloaded / 1_000_000)
                        is DownloadStatus.DownloadFailed -> label.setText(R.string.ai_state_failed)
                        DownloadStatus.DownloadCompleted -> showAiState()
                        else -> {}
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                label.setText(R.string.ai_state_failed)
            }
        }
    }
}
