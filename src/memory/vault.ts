// =============================================================================
// Where the per-person memory is kept (Plan 14.2): one encrypted item per
// chat in chrome.storage.local ("person_" + hashed chat id).
//
// Encryption: AES-GCM with a key made by the browser that scripts can't read
// out (non-extractable), kept in this extension's IndexedDB. It keeps the
// storage files unreadable at a glance, names included. It does NOT stop
// someone who has the whole Chrome profile, and the privacy page doesn't
// claim it does. Background worker only: content scripts never see records.
// =============================================================================

import { browser } from "#imports"
import { MAX_PEOPLE, type PersonRecord, type PersonSummary, isStale, expireMessages, summarize } from "./people"

const PREFIX = "person_"

export interface Cipher {
  seal(plain: string): Promise<{ iv: string; data: string }>
  open(box: { iv: string; data: string }): Promise<string>
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))

/** AES-GCM; the key is fetched on first use. */
export function aesCipher(getKey: () => Promise<CryptoKey>): Cipher {
  let cached: Promise<CryptoKey> | null = null
  const key = () => (cached ??= getKey().catch(err => { cached = null; throw err }))
  return {
    async seal(plain) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), new TextEncoder().encode(plain))
      return { iv: b64(iv), data: b64(new Uint8Array(data)) }
    },
    async open(box) {
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv) }, await key(), unb64(box.data))
      return new TextDecoder().decode(plain)
    },
  }
}

const DB = "sentiment-guide-memory"
const STORE = "keys"

function idb<T>(run: (store: IDBObjectStore) => IDBRequest<T>, mode: IDBTransactionMode): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1)
    open.onupgradeneeded = () => open.result.createObjectStore(STORE)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const req = run(open.result.transaction(STORE, mode).objectStore(STORE))
      req.onsuccess = () => { resolve(req.result); open.result.close() }
      req.onerror = () => { reject(req.error); open.result.close() }
    }
  })
}

/** The extension's memory key: made once, kept in IndexedDB, never readable by scripts. */
export async function memoryKey(): Promise<CryptoKey> {
  const existing = await idb<CryptoKey | undefined>(s => s.get("memory"), "readonly")
  if (existing) return existing
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
  await idb(s => s.put(key, "memory"), "readwrite")
  return key
}

/** Forget the key too (Delete everything): old items can never be read again. */
export function forgetMemoryKey(): Promise<void> {
  return new Promise(resolve => {
    const req = indexedDB.deleteDatabase(DB)
    req.onsuccess = req.onerror = req.onblocked = () => resolve()
  })
}

export interface Vault {
  get(id: string): Promise<PersonRecord | null>
  put(id: string, record: PersonRecord): Promise<void>
  remove(id: string): Promise<void>
  /** Everyone remembered, newest first, without message text. */
  list(): Promise<PersonSummary[]>
  /** Drop old messages and forgotten chats; keep at most MAX_PEOPLE. Returns how many chats were removed. */
  cleanUp(now?: number): Promise<number>
  clear(): Promise<void>
}

export function vault(cipher: Cipher): Vault {
  const area = browser.storage.local

  async function all(): Promise<Record<string, { iv: string; data: string }>> {
    const items = await area.get(null)
    return Object.fromEntries(Object.entries(items).filter(([k]) => k.startsWith(PREFIX))) as Record<string, { iv: string; data: string }>
  }

  async function read(box: { iv: string; data: string } | undefined): Promise<PersonRecord | null> {
    if (!box) return null
    // A record sealed with a key that's gone (Delete everything ran mid-way) reads as forgotten
    try { return JSON.parse(await cipher.open(box)) as PersonRecord } catch { return null }
  }

  const self: Vault = {
    async get(id) {
      return read((await area.get(PREFIX + id))[PREFIX + id] as { iv: string; data: string } | undefined)
    },
    async put(id, record) {
      await area.set({ [PREFIX + id]: await cipher.seal(JSON.stringify(record)) })
    },
    async remove(id) {
      await area.remove(PREFIX + id)
    },
    async list() {
      const out: PersonSummary[] = []
      for (const [key, box] of Object.entries(await all())) {
        const r = await read(box)
        if (r) out.push(summarize(key.slice(PREFIX.length), r))
      }
      return out.sort((a, b) => b.lastSeen - a.lastSeen)
    },
    async cleanUp(now = Date.now()) {
      const entries: [string, PersonRecord | null][] = []
      for (const [key, box] of Object.entries(await all())) entries.push([key, await read(box)])
      const live = entries
        .filter((e): e is [string, PersonRecord] => !!e[1] && !isStale(e[1], now))
        .sort((a, b) => b[1].lastSeen - a[1].lastSeen)
      const keep = new Set(live.slice(0, MAX_PEOPLE).map(([k]) => k))
      const drop = entries.map(([k]) => k).filter(k => !keep.has(k))
      if (drop.length) await area.remove(drop)
      for (const [key, record] of live.slice(0, MAX_PEOPLE)) {
        const fresh = expireMessages(record, now)
        if (fresh !== record) await area.set({ [key]: await cipher.seal(JSON.stringify(fresh)) })
      }
      return drop.length
    },
    async clear() {
      await area.remove(Object.keys(await all()))
    },
  }
  return self
}
