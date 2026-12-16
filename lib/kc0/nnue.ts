import { parsePgn, Position, START_FEN } from "./engine"

export const NNUE_VERSION = 1
export const NNUE_FEATURES = 1536
export const NNUE_HIDDEN = 24

export interface NnueModel {
  format: "kc0-nnue"
  version: number
  inputSize: number
  hiddenSize: number
  featureWeights: number[]
  hiddenBias: number[]
  outputWeights: number[]
  outputBias: number
  trainedExamples: number
  seed: number
}

export interface NnueSample {
  fen: string
  target: number
}

export interface TrainingMetrics {
  epoch: number
  trainLoss: number
  validationLoss: number
  validationAccuracy: number
  learningRate: number
  samplesPerSecond: number
  overfitting: boolean
}

function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

export function createNnueModel(seed = 42): NnueModel {
  const random = seeded(seed)
  return {
    format: "kc0-nnue",
    version: NNUE_VERSION,
    inputSize: NNUE_FEATURES,
    hiddenSize: NNUE_HIDDEN,
    featureWeights: Array.from({ length: NNUE_FEATURES * NNUE_HIDDEN }, () => (random() - 0.5) * 0.035),
    hiddenBias: Array.from({ length: NNUE_HIDDEN }, () => 0),
    outputWeights: Array.from({ length: NNUE_HIDDEN }, () => (random() - 0.5) * 0.04),
    outputBias: 0,
    trainedExamples: 0,
    seed,
  }
}

export function validateNnueModel(value: unknown): value is NnueModel {
  if (!value || typeof value !== "object") return false
  const m = value as Partial<NnueModel>
  return m.format === "kc0-nnue" && m.version === NNUE_VERSION && m.inputSize === NNUE_FEATURES && m.hiddenSize === NNUE_HIDDEN &&
    Array.isArray(m.featureWeights) && m.featureWeights.length === NNUE_FEATURES * NNUE_HIDDEN && m.featureWeights.every(Number.isFinite) &&
    Array.isArray(m.hiddenBias) && m.hiddenBias.length === NNUE_HIDDEN && m.hiddenBias.every(Number.isFinite) &&
    Array.isArray(m.outputWeights) && m.outputWeights.length === NNUE_HIDDEN && m.outputWeights.every(Number.isFinite) && Number.isFinite(m.outputBias) &&
    Number.isSafeInteger(m.trainedExamples) && (m.trainedExamples ?? -1) >= 0 && Number.isSafeInteger(m.seed)
}

function activeFeatures(pos: Pick<Position, "board">): number[] {
  const features: number[] = []
  let whiteKing = 0
  let blackKing = 0
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) continue
    const piece = pos.board[sq]
    if (piece === "K") whiteKing = ((sq >> 4) * 8) + (sq & 7)
    if (piece === "k") blackKing = ((sq >> 4) * 8) + (sq & 7)
  }
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) continue
    const piece = pos.board[sq]
    if (!piece) continue
    const side = piece === piece.toUpperCase() ? 0 : 6
    const kind = "pnbrqk".indexOf(piece.toLowerCase())
    const square = ((sq >> 4) * 8) + (sq & 7)
    features.push((side + kind) * 64 + square)
    const king = side === 0 ? whiteKing : blackKing
    const kingFile = king & 7
    const kingRank = king >> 3
    const relativeFile = Math.max(0, Math.min(7, (sq & 7) - kingFile + 3))
    const relativeRank = Math.max(0, Math.min(7, (sq >> 4) - kingRank + 3))
    features.push(768 + (side + kind) * 64 + relativeRank * 8 + relativeFile)
  }
  return features
}

function forward(model: NnueModel, features: number[]) {
  const hidden = new Float64Array(NNUE_HIDDEN)
  for (let i = 0; i < NNUE_HIDDEN; i++) hidden[i] = model.hiddenBias[i]
  for (const feature of features) {
    const offset = feature * NNUE_HIDDEN
    for (let i = 0; i < NNUE_HIDDEN; i++) hidden[i] += model.featureWeights[offset + i]
  }
  for (let i = 0; i < NNUE_HIDDEN; i++) hidden[i] = Math.max(0, hidden[i])
  let raw = model.outputBias
  for (let i = 0; i < NNUE_HIDDEN; i++) raw += hidden[i] * model.outputWeights[i]
  const activation = Math.tanh(raw)
  return { hidden, activation, score: activation * 1200 }
}

export function evaluateNnueWhite(pos: Position, model: NnueModel): number {
  return Math.round(forward(model, activeFeatures(pos)).score)
}

function lossOn(model: NnueModel, samples: NnueSample[]) {
  if (!samples.length) return 0
  let total = 0
  for (const sample of samples) {
    const p = new Position(sample.fen)
    const error = forward(model, activeFeatures(p)).activation - sample.target
    total += error * error
  }
  return total / samples.length
}

export function evaluateNnueSamples(model: NnueModel, samples: NnueSample[]) {
  if (!validateNnueModel(model)) throw new Error("Cannot evaluate an incompatible NNUE model.")
  if (!samples.length) throw new Error("A held-out set is required to compare models.")
  return lossOn(model, samples)
}

export async function trainNnue(
  original: NnueModel,
  samples: NnueSample[],
  epochs: number,
  onProgress: (metric: TrainingMetrics) => void,
  cancelled: () => boolean,
): Promise<NnueModel> {
  if (samples.length < 4) throw new Error("Import a PGN with at least four labeled positions.")
  const shuffled = [...samples]
  const random = seeded(original.seed + original.trainedExamples + samples.length)
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  const split = Math.max(1, Math.floor(shuffled.length * 0.85))
  const training = shuffled.slice(0, split)
  const validation = shuffled.slice(split)
  const model: NnueModel = { ...original, featureWeights: [...original.featureWeights], hiddenBias: [...original.hiddenBias], outputWeights: [...original.outputWeights] }
  const batchSize = 32
  const validationHistory: number[] = []
  let bestLoss = lossOn(model, validation)
  let bestModel: NnueModel = { ...model, featureWeights: [...model.featureWeights], hiddenBias: [...model.hiddenBias], outputWeights: [...model.outputWeights] }
  let staleEpochs = 0
  for (let epoch = 0; epoch < epochs; epoch++) {
    const started = performance.now()
    for (let base = 0; base < training.length; base += batchSize) {
      if (cancelled()) return bestModel
      const batch = training.slice(base, base + batchSize)
      const gradFeatures = new Map<number, Float64Array>()
      const gradHidden = new Float64Array(NNUE_HIDDEN)
      const gradOutput = new Float64Array(NNUE_HIDDEN)
      let gradBias = 0
      for (const sample of batch) {
        const position = new Position(sample.fen)
        const features = activeFeatures(position)
        const pass = forward(model, features)
        const dRaw = (2 * (pass.activation - sample.target) * (1 - pass.activation * pass.activation)) / batch.length
        gradBias += dRaw
        for (let i = 0; i < NNUE_HIDDEN; i++) {
          gradOutput[i] += dRaw * pass.hidden[i]
          const upstream = pass.hidden[i] > 0 ? dRaw * model.outputWeights[i] : 0
          gradHidden[i] += upstream
          for (const feature of features) {
            let gradient = gradFeatures.get(feature)
            if (!gradient) { gradient = new Float64Array(NNUE_HIDDEN); gradFeatures.set(feature, gradient) }
            gradient[i] += upstream
          }
        }
      }
      const learningRate = 0.04 / (1 + epoch * 0.18)
      const apply = (value: number, gradient: number) => value - learningRate * Math.max(-1, Math.min(1, gradient))
      for (const [feature, gradient] of gradFeatures) {
        const offset = feature * NNUE_HIDDEN
        for (let i = 0; i < NNUE_HIDDEN; i++) model.featureWeights[offset + i] = apply(model.featureWeights[offset + i], gradient[i])
      }
      for (let i = 0; i < NNUE_HIDDEN; i++) {
        model.hiddenBias[i] = apply(model.hiddenBias[i], gradHidden[i])
        model.outputWeights[i] = apply(model.outputWeights[i], gradOutput[i])
      }
      model.outputBias = apply(model.outputBias, gradBias)
      if (base % (batchSize * 8) === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
    const trainLoss = lossOn(model, training)
    const validationLoss = lossOn(model, validation)
    validationHistory.push(validationLoss)
    const history = validationHistory.slice(-3)
    const overfitting = history.length === 3 && history[0] < history[1] && history[1] < history[2]
    let correct = 0
    for (const sample of validation) {
      const predicted = Math.tanh(forward(model, activeFeatures(new Position(sample.fen))).activation * 4)
      if (Math.sign(predicted) === Math.sign(sample.target)) correct++
    }
    model.trainedExamples += training.length
    if (validationLoss < bestLoss) {
      bestLoss = validationLoss
      bestModel = { ...model, featureWeights: [...model.featureWeights], hiddenBias: [...model.hiddenBias], outputWeights: [...model.outputWeights] }
      staleEpochs = 0
    } else {
      staleEpochs++
    }
    onProgress({ epoch: epoch + 1, trainLoss, validationLoss, validationAccuracy: validation.length ? correct / validation.length : 0, learningRate: 0.04 / (1 + epoch * 0.18), samplesPerSecond: Math.round(training.length / Math.max(0.001, (performance.now() - started) / 1000)), overfitting })
    if (overfitting || staleEpochs >= 3) break
  }
  return bestModel
}

export function samplesFromPgn(text: string): NnueSample[] {
  const headers: Record<string, string> = {}
  for (const match of text.matchAll(/^\[(\w+)\s+"(.*?)"\]\s*$/gm)) headers[match[1]] = match[2]
  const result = headers.Result
  const target = result === "1-0" ? 1 : result === "0-1" ? -1 : result === "1/2-1/2" ? 0 : null
  if (target === null) throw new Error("PGN needs a decisive result or 1/2-1/2 draw tag.")
  const parsed = parsePgn(text)
  const position = new Position(parsed.fen || START_FEN)
  const samples: NnueSample[] = []
  for (const move of parsed.moves) {
    samples.push({ fen: position.fen(), target })
    position.push(move)
  }
  return samples
}

