export const STOCKFISH_NETWORK_LIMIT = 64 * 1024 * 1024

export async function readStockfishNetwork(file: File): Promise<ArrayBuffer> {
  if (!file.name.toLowerCase().endsWith(".nnue")) {
    throw new Error("Choose a Stockfish .nnue network. KC0 JSON models use a different format.")
  }
  if (file.size < 1024) {
    throw new Error("The network file is empty or too small to be a valid Stockfish network.")
  }
  if (file.size > STOCKFISH_NETWORK_LIMIT) {
    throw new Error("For mobile memory safety, Stockfish networks must be 64 MB or smaller.")
  }

  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let firstByte = 0
  while (firstByte < bytes.length && (bytes[firstByte] === 9 || bytes[firstByte] === 10 || bytes[firstByte] === 13 || bytes[firstByte] === 32)) {
    firstByte++
  }
  if (firstByte === bytes.length || bytes[firstByte] === 123 || bytes[firstByte] === 60) {
    throw new Error("This looks like a text or KC0 JSON file, not a binary Stockfish .nnue network.")
  }
  return buffer
}
