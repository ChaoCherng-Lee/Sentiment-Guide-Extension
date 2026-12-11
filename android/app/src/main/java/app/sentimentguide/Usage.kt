package app.sentimentguide

import android.content.Context

/**
 * How much "Check tone" is used (Plan 15.2): it decides whether the keyboard
 * (15.5) is worth building. Counts only, on this phone only, never sent.
 */
class Usage(context: Context) {
    private val prefs = context.getSharedPreferences("usage", Context.MODE_PRIVATE)

    val checks get() = prefs.getInt(CHECKS, 0)
    val flags get() = prefs.getInt(FLAGS, 0)
    val rewritesTaken get() = prefs.getInt(REWRITES, 0)

    fun checked(flagged: Boolean) = prefs.edit()
        .putInt(CHECKS, checks + 1)
        .putInt(FLAGS, flags + if (flagged) 1 else 0)
        .apply()

    fun tookRewrite() = prefs.edit().putInt(REWRITES, rewritesTaken + 1).apply()

    private companion object {
        const val CHECKS = "checks"
        const val FLAGS = "flags"
        const val REWRITES = "rewrites"
    }
}
