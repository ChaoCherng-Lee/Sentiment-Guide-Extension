package app.sentimentguide

import android.app.Activity
import android.os.Bundle
import android.widget.TextView

/** Opened from the launcher: how to use it, and how much it's been used (on this phone only). */
class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
    }

    override fun onResume() {
        super.onResume()
        val usage = Usage(this)
        findViewById<TextView>(R.id.usage).text =
            getString(R.string.usage_counts, usage.checks, usage.flags, usage.rewritesTaken)
    }
}
