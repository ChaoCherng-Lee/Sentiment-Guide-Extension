package app.sentimentguide.ai

import app.sentimentguide.rules.Tone
import java.util.regex.Pattern

/** Rewrite style, as in the extension: Gmail's default is formal, everything else casual. */
enum class Style { CASUAL, FORMAL, DIRECT }

/**
 * The extension's AI prompts (src/analysis/prompts.ts), for the phone. The
 * instructions come word for word from assets/prompts.txt (npm run
 * sync:android); this file builds the user message around them the way
 * prompts.ts does with no chat context, the only kind a phone has (Plan 15.6).
 * PromptsTest checks both build the same text.
 */
class Prompts private constructor(
    val verdictSystem: String,
    private val advice: Map<Style, String>,
    private val tags: Map<String, Tag>,
    private val emoji: Map<String, EmojiNote>,
) {
    private class Tag(val meaning: String, val notLiteral: Boolean)
    private class EmojiNote(val lean: String, val reading: String)

    private val tagPattern: Pattern = Pattern.compile(
        "(?:^|\\s)/(" + tags.keys.joinToString("|") + ")(?=$|[\\s.,!?)])",
        Pattern.CASE_INSENSITIVE,
    )

    /** The user message for the verdict. `email`: written in Gmail or Outlook. */
    fun verdictUser(text: String, email: Boolean): String {
        val parts = mutableListOf<String>()
        val notes = mutableListOf<String>()
        if (email) notes += "This is an email: judge it as semi-formal unless it's to family."
        toneTagNote(text)?.let { notes += it }
        if (notes.isNotEmpty()) parts += "Notes for this message:\n" + notes.joinToString("\n") { "- $it" }
        emojiBlock(text)?.let { parts += it }
        parts += "Message to check:\n" + fence(text)
        return parts.joinToString("\n\n")
    }

    fun adviceSystem(text: String, style: Style): String =
        listOfNotNull(advice.getValue(style), emojiBlock(text)).joinToString("\n\n")

    fun adviceUser(text: String, tone: Tone, phrase: String): String {
        val why = if (phrase.isNotEmpty()) " because of \"$phrase\"" else ""
        val how = if (tone == Tone.RED) "red (unkind)" else "yellow (might come across badly)"
        return "This message was flagged $how$why:\n" + fence(text)
    }

    private fun toneTagNote(text: String): String? {
        val found = LinkedHashMap<String, Tag>()
        val m = tagPattern.matcher(text)
        while (m.find()) {
            val code = m.group(1)!!.lowercase()
            found.putIfAbsent(code, tags.getValue(code))
        }
        if (found.isEmpty()) return null
        val list = found.entries.joinToString(", ") { (code, tag) -> "/$code = ${tag.meaning}" }
        return if (found.values.any { it.notLiteral } && "srs" !in found) {
            "The writer marked this message with tone tags ($list), so the words aren't meant literally. " +
                "Return green unless it is cruel even as a joke (e.g. telling someone to hurt themselves, " +
                "mocking their looks or saying they have no friends)."
        } else {
            "The writer marked this message with tone tags ($list): they mean it. Judge the words as written."
        }
    }

    /** How the emoji in the message are usually read: only those we have notes on, once each. */
    private fun emojiBlock(text: String): String? {
        val seen = mutableSetOf<String>()
        val lines = mutableListOf<String>()
        for (cluster in Graphemes.split(text)) {
            val key = emojiKey(cluster) ?: continue
            if (!seen.add(key)) continue
            val note = emoji.getValue(key)
            lines += "- $cluster (${LEAN[note.lean] ?: note.lean}): ${note.reading}"
        }
        if (lines.isEmpty()) return null
        return "How the emoji in this message are often read:\n" + lines.joinToString("\n")
    }

    /** As lexiconKey() in emoji.ts: no skin tone or variation selector; ZWJ sequences fall back to their base. */
    private fun emojiKey(cluster: String): String? {
        val plain = buildString {
            cluster.codePoints().forEach { if (it !in 0x1F3FB..0x1F3FF && it != 0xFE0F) appendCodePoint(it) }
        }
        if (plain in emoji) return plain
        val base = plain.substringBefore('‍')
        return if (base in emoji) base else null
    }

    companion object {
        private val LEAN = mapOf(
            "friendly" to "usually friendly",
            "depends" to "depends on context",
            "negative" to "can sound negative",
        )

        private fun fence(text: String) = "\"\"\"\n$text\n\"\"\""

        /** Reads prompts.txt: sections that start with a "=== name" line. */
        fun parse(txt: String): Prompts {
            val sections = LinkedHashMap<String, StringBuilder>()
            var current: StringBuilder? = null
            for (line in txt.split("\n")) {
                if (line.startsWith("=== ")) {
                    current = StringBuilder().also { sections[line.removePrefix("=== ")] = it }
                } else if (current != null) {
                    if (current.isNotEmpty() || line.isNotEmpty()) current.append(line).append('\n')
                }
            }
            fun section(name: String) = requireNotNull(sections[name]) { "prompts.txt has no $name" }.toString().trimEnd('\n')

            val tags = LinkedHashMap<String, Tag>()
            for (row in section("tone_tags").lines()) {
                val (code, meaning, kind) = row.split("\t")
                tags[code] = Tag(meaning, kind == "not_literal")
            }
            val emoji = HashMap<String, EmojiNote>()
            for (row in section("emoji").lines()) {
                val (e, lean, reading) = row.split("\t")
                emoji[e] = EmojiNote(lean, reading)
            }
            return Prompts(
                section("verdict"),
                Style.entries.associateWith { section("advice " + it.name.lowercase()) },
                tags,
                emoji,
            )
        }
    }
}

/**
 * Characters as a person sees them, enough for emoji: a base with its
 * variation selector, skin tone, keycap or tags, joined by ZWJ to the next,
 * and flag pairs. Java 17's BreakIterator splits ZWJ emoji, so this is done
 * by hand, the same on the phone and in unit tests.
 */
object Graphemes {
    private fun extends(cp: Int) =
        cp == 0xFE0F || cp == 0xFE0E || cp == 0x20E3 || cp in 0x1F3FB..0x1F3FF || cp in 0xE0020..0xE007F ||
            Character.getType(cp).let {
                it == Character.NON_SPACING_MARK.toInt() || it == Character.ENCLOSING_MARK.toInt() ||
                    it == Character.COMBINING_SPACING_MARK.toInt()
            }

    private fun regional(cp: Int) = cp in 0x1F1E6..0x1F1FF

    fun split(text: String): List<String> {
        val cps = text.codePoints().toArray()
        val out = mutableListOf<String>()
        var i = 0
        while (i < cps.size) {
            val start = i
            if (regional(cps[i]) && i + 1 < cps.size && regional(cps[i + 1])) {
                i += 2
            } else {
                i++
                while (i < cps.size) {
                    if (extends(cps[i])) i++
                    else if (cps[i] == 0x200D && i + 1 < cps.size) i += 2
                    else break
                }
            }
            out += String(cps, start, i - start)
        }
        return out
    }
}
