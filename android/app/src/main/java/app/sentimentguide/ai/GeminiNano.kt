package app.sentimentguide.ai

import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.SystemInstruction
import com.google.mlkit.genai.prompt.TextPart
import com.google.mlkit.genai.prompt.generateContentRequest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow

/**
 * Gemini Nano, the AI built into some phones (Pixel 10, Galaxy S26 and
 * others), through ML Kit's Prompt API (Plan 15.3). It runs in Android's
 * AICore service, on the phone: this app still has no internet access (the
 * manifest removes the permission ML Kit asks for, Plan 15.4). AICore
 * downloads the model itself, over its own connection, once.
 */
class GeminiNano : OnPhoneModel {
    private val model = Generation.getClient()
    private var systemPrompts: Boolean? = null

    override suspend fun state(): ModelState = try {
        when (model.checkStatus()) {
            FeatureStatus.AVAILABLE -> ModelState.READY
            FeatureStatus.DOWNLOADABLE -> ModelState.DOWNLOADABLE
            FeatureStatus.DOWNLOADING -> ModelState.DOWNLOADING
            else -> ModelState.UNAVAILABLE
        }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        // No AICore on this phone (emulators, older phones): rules only
        ModelState.UNAVAILABLE
    }

    override suspend fun generate(system: String, user: String, maxTokens: Int): String {
        val withSystem = systemPrompts ?: runCatching { model.isSystemPromptAvailable() }.getOrDefault(false)
            .also { systemPrompts = it }
        val request = if (withSystem) {
            generateContentRequest(SystemInstruction(system), TextPart(user)) {
                temperature = 0f
                topK = 1
                maxOutputTokens = maxTokens
            }
        } else {
            // Older Nano versions take one text: the instructions go first
            generateContentRequest(TextPart("$system\n\n$user")) {
                temperature = 0f
                topK = 1
                maxOutputTokens = maxTokens
            }
        }
        return model.generateContent(request).candidates.firstOrNull()?.text.orEmpty()
    }

    /** Asks AICore to download the model; progress until it's done or fails. */
    fun download(): Flow<DownloadStatus> = model.download()

    /** Loads the model, so the first check after the app opens isn't slow. */
    suspend fun warm() {
        runCatching { model.warmup() }
    }

    fun close() = model.close()
}
