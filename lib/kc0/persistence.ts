import { Position, sameMove, type Move } from "./engine"

export type MistakeCategory =
  | "Tactical mistakes"
  | "Positional mistakes"
  | "Calculation mistakes"
  | "King safety mistakes"
  | "Pawn structure mistakes"
  | "Endgame mistakes"
  | "Opening mistakes"
  | "Time management mistakes"
  | "Defensive mistakes"
  | "Evaluation mistakes"

export type MistakeSeverity = "inaccuracy" | "mistake" | "blunder"

export interface GameRecord {
  id: string
  createdAt: string
  initialFen: string
  moves: Move[]
  result: string
  pgn: string
  white: string
  black: string
  engineVersion: string
  reviewStatus: "pending-reference" | "reviewed"
  referenceEngine?: string
  source?: "board" | "arena"
  reviewPlies?: number[]
}

export interface MistakeRecord {
  id: string
  gameId: string
  createdAt: string
  ply: number
  color: "w" | "b"
  fen: string
  chosenMove: Move
  alternativeMove: Move
  evaluationBefore: number
  evaluationAfter: number
  bestContinuation: Move[]
  centipawnLoss: number
  severity: MistakeSeverity
  category: MistakeCategory
  explanation: string
  exercise: string
  referenceEngine: string
}

export interface ModelRecord {
  id: string
  version: number
  savedAt: string
  status: "stable" | "experimental"
  name: string
  benchmarkSummary: string
  model: unknown
}

export interface MatchRecord {
  id: string
  createdAt: string
  tournamentId: string
  tournamentSize: number
  pgn: string
  initialFen: string
  moves: Move[]
  result: "1-0" | "0-1" | "1/2-1/2" | "*"
  whiteEngine: string
  blackEngine: string
  engineVersion: string
  stockfishVersion?: string
  mittensVersion?: string
  networkName?: string
  networkFingerprint?: string
  depth: number
  timeMs: number
  openingIndex: number
  openingSet: "balanced" | "open-game"
  openingName: string
  mode: "kc0-stockfish" | "stockfish-stockfish" | "kc0-kc0" | "kc0-mittens" | "mittens-mittens"
  kc0Color: "w" | "b" | null
  challengeSeriesId?: string
  challengeAttempt: boolean
  completed: boolean
  verified: boolean
  searchLog: { ply: number; side: "w" | "b"; engine: "kc0" | "stockfish" | "mittens"; move: string; score: number; depth: number; nodes: number; ms: number }[]
  errorMessage?: string
}

const DATABASE_NAME = "kc0-v3"
const DATABASE_VERSION = 1
const STORE_NAMES = ["games", "mistakes", "models", "matches", "preferences"] as const

type PreferenceRecord = { key: string; value: unknown }

const preferenceValidators: Record<string, (value: unknown) => boolean> = {
  "kc0-theme": (value) => typeof value === "string" && ["obsidian", "midnight-purple", "cyber-blue", "emerald", "classic-tournament", "minimal-white"].includes(value),
  "kc0-board-theme": (value) => typeof value === "string" && ["sage", "slate", "sand"].includes(value),
  "kc0-piece-set": (value) => typeof value === "string" && ["provided", "neo", "classic"].includes(value),
  "kc0-sound-enabled": (value) => typeof value === "boolean",
  "kc0-sound-volume": (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100,
  "kc0-sound-theme": (value) => typeof value === "string" && ["soft", "classic", "arcade"].includes(value),
  "kc0-sound-category": (value) => typeof value === "string" && ["all", "captures", "alerts"].includes(value),
  "kc0-animations-enabled": (value) => typeof value === "boolean",
}

let databasePromise: Promise<IDBDatabase> | null = null

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("Persistent browser storage is unavailable in this environment."))
  if (!databasePromise) {
    databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains("games")) {
          const games = db.createObjectStore("games", { keyPath: "id" })
          games.createIndex("createdAt", "createdAt")
        }
        if (!db.objectStoreNames.contains("mistakes")) {
          const mistakes = db.createObjectStore("mistakes", { keyPath: "id" })
          mistakes.createIndex("gameId", "gameId")
          mistakes.createIndex("category", "category")
          mistakes.createIndex("createdAt", "createdAt")
        }
        if (!db.objectStoreNames.contains("models")) db.createObjectStore("models", { keyPath: "id" })
        if (!db.objectStoreNames.contains("matches")) {
          const matches = db.createObjectStore("matches", { keyPath: "id" })
          matches.createIndex("createdAt", "createdAt")
        }
        if (!db.objectStoreNames.contains("preferences")) db.createObjectStore("preferences", { keyPath: "key" })
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => {
          db.close()
          databasePromise = null
        }
        resolve(db)
      }
      request.onerror = () => reject(request.error ?? new Error("Could not open KC0 storage."))
      request.onblocked = () => reject(new Error("KC0 storage upgrade is blocked by another open tab. Close the other tab and retry."))
    }).catch((error) => {
      databasePromise = null
      throw error
    })
  }
  return databasePromise!
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error("KC0 storage request failed."))
  })
}

async function withStore<T>(name: (typeof STORE_NAMES)[number], mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase()
  const transaction = db.transaction(name, mode)
  const result = requestValue(operation(transaction.objectStore(name)))
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error("KC0 storage transaction failed."))
    transaction.onabort = () => reject(transaction.error ?? new Error("KC0 storage transaction was aborted."))
  })
  return result
}

export const saveGame = (record: GameRecord) => withStore("games", "readwrite", (store) => store.put(record))
export const listGames = async () => (await withStore("games", "readonly", (store) => store.getAll())) as GameRecord[]
export const saveMistake = (record: MistakeRecord) => withStore("mistakes", "readwrite", (store) => store.put(record))

export async function saveMistakes(records: MistakeRecord[]) {
  if (!records.length) return
  const db = await openDatabase()
  const transaction = db.transaction("mistakes", "readwrite")
  const store = transaction.objectStore("mistakes")
  for (const record of records) store.put(record)
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save mistake review."))
    transaction.onabort = () => reject(transaction.error ?? new Error("Mistake review was aborted."))
  })
}

export async function replaceMistakesForGame(gameId: string, records: MistakeRecord[]): Promise<void> {
  const db = await openDatabase()
  const transaction = db.transaction("mistakes", "readwrite")
  const store = transaction.objectStore("mistakes")
  const cursorRequest = store.index("gameId").openCursor(gameId)
  cursorRequest.onsuccess = () => {
    const cursor = cursorRequest.result
    if (cursor) {
      store.delete(cursor.primaryKey)
      cursor.continue()
      return
    }
    for (const record of records) store.put(record)
  }
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not replace mistake review."))
    transaction.onabort = () => reject(transaction.error ?? new Error("Mistake review replacement was aborted."))
  })
}

export const listMistakes = async () => (await withStore("mistakes", "readonly", (store) => store.getAll())) as MistakeRecord[]
export const listMistakesForGame = async (gameId: string) => (await withStore("mistakes", "readonly", (store) => store.index("gameId").getAll(gameId))) as MistakeRecord[]
export const saveModel = (record: ModelRecord) => withStore("models", "readwrite", (store) => store.put(record))
export const listModels = async () => (await withStore("models", "readonly", (store) => store.getAll())) as ModelRecord[]
export const saveMatch = (record: MatchRecord) => withStore("matches", "readwrite", (store) => store.put(record))
export const listMatches = async () => (await withStore("matches", "readonly", (store) => store.getAll())) as MatchRecord[]
export const listPreferences = async () => (await withStore("preferences", "readonly", (store) => store.getAll())) as PreferenceRecord[]

export async function savePreference<T>(key: string, value: T): Promise<void> {
  await withStore("preferences", "readwrite", (store) => store.put({ key, value }))
}

export async function loadPreference<T>(key: string, fallback: T): Promise<T> {
  const row = await withStore("preferences", "readonly", (store) => store.get(key)) as { key: string; value: T } | undefined
  return row?.value ?? fallback
}

export async function exportArchive(): Promise<string> {
  const [games, mistakes, models, matches, preferences] = await Promise.all([listGames(), listMistakes(), listModels(), listMatches(), listPreferences()])
  return JSON.stringify({ format: "kc0-v3-archive", schemaVersion: 1, exportedAt: new Date().toISOString(), games, mistakes, models, matches, preferences }, null, 2)
}

export async function importArchive(text: string): Promise<{ games: number; mistakes: number; models: number; matches: number; preferences: number }> {
  if (text.length > 25_000_000) throw new Error("Backup is larger than the 25 MB safety limit.")
  const parsed: unknown = JSON.parse(text)
  if (!parsed || typeof parsed !== "object") throw new Error("This backup is not a KC0 archive.")
  const archive = parsed as Record<string, unknown>
  if (archive.format !== "kc0-v3-archive" || archive.schemaVersion !== 1) throw new Error("Unsupported KC0 archive format or version.")
  const games = Array.isArray(archive.games) ? archive.games as GameRecord[] : []
  const mistakes = Array.isArray(archive.mistakes) ? archive.mistakes as MistakeRecord[] : []
  const models = Array.isArray(archive.models) ? archive.models as ModelRecord[] : []
  const matches = Array.isArray(archive.matches) ? archive.matches as MatchRecord[] : []
  const preferences = Array.isArray(archive.preferences) ? archive.preferences as PreferenceRecord[] : []
  for (const game of games) {
    if (!game || typeof game.id !== "string" || typeof game.initialFen !== "string" || typeof game.pgn !== "string" || !Array.isArray(game.moves)) throw new Error("Backup contains an invalid game record.")
  }
  for (const mistake of mistakes) {
    if (!mistake || typeof mistake.id !== "string" || typeof mistake.gameId !== "string" || typeof mistake.fen !== "string" || !Number.isFinite(mistake.centipawnLoss)) throw new Error("Backup contains an invalid mistake record.")
  }
  for (const model of models) if (!model || typeof model.id !== "string" || !["stable", "experimental"].includes(model.status)) throw new Error("Backup contains an invalid model record.")
  for (const match of matches) if (!match || typeof match.id !== "string" || !["1-0", "0-1", "1/2-1/2", "*"].includes(match.result)) throw new Error("Backup contains an invalid match record.")
  const seenPreferenceKeys = new Set<string>()
  for (const preference of preferences) {
    if (!preference || typeof preference.key !== "string" || seenPreferenceKeys.has(preference.key)) throw new Error("Backup contains an invalid preference record.")
    const validateValue = Object.prototype.hasOwnProperty.call(preferenceValidators, preference.key) ? preferenceValidators[preference.key] : undefined
    if (!validateValue || !validateValue(preference.value)) throw new Error(`Backup contains an unsupported value for preference ${preference.key}.`)
    seenPreferenceKeys.add(preference.key)
  }
  const db = await openDatabase()
  const transaction = db.transaction(["games", "mistakes", "models", "matches", "preferences"], "readwrite")
  for (const [name, rows] of [["games", games], ["mistakes", mistakes], ["models", models], ["matches", matches]] as const) {
    const store = transaction.objectStore(name)
    for (const row of rows) store.put(row)
  }
  const preferencesStore = transaction.objectStore("preferences")
  for (const preference of preferences) preferencesStore.put(preference)
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not import backup."))
    transaction.onabort = () => reject(transaction.error ?? new Error("Backup import was aborted."))
  })
  return { games: games.length, mistakes: mistakes.length, models: models.length, matches: matches.length, preferences: preferences.length }
}
