"use client"

import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import { Position, SearchEngine } from "@/lib/kc0/engine"
import { createNnueModel, evaluateNnueWhite, samplesFromPgn, trainNnue, validateNnueModel, type NnueModel, type TrainingMetrics } from "@/lib/kc0/nnue"
import { readStockfishNetwork } from "@/lib/kc0/stockfish"

type LabTab = "neural" | "gpu" | "strength"
type Props = {
  fen: string
  onModelChange: (model: NnueModel | null) => void
  onStockfishNetworkChange: (network: ArrayBuffer, fileName: string) => void
  stockfishStatus: "idle" | "loading" | "ready" | "error"
  stockfishNetworkName: string | null
  onTests: () => void
  onBenchmark: () => void
  report: string
}

export function NeuralLab({ fen, onModelChange, onStockfishNetworkChange, stockfishStatus, stockfishNetworkName, onTests, onBenchmark, report }: Props) {
  const [tab, setTab] = useState<LabTab>("neural")
  const [model, setModel] = useState<NnueModel>(() => createNnueModel())
  const [pgn, setPgn] = useState("")
  const [sampleCount, setSampleCount] = useState(0)
  const [metrics, setMetrics] = useState<TrainingMetrics[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("No model trained yet. Weights are initialized deterministically.")
  const [stockfishMessage, setStockfishMessage] = useState("")
  const stopRef = useRef(false)
  const classicScore = new SearchEngine().evaluateWhite(new Position(fen))
  const neuralScore = evaluateNnueWhite(new Position(fen), model)

  const updateModel = (next: NnueModel) => {
    setModel(next)
    onModelChange(next)
  }

  const train = async () => {
    try {
      const samples = samplesFromPgn(pgn)
      if (samples.length < 4) throw new Error("The PGN must contain at least four moves.")
      setBusy(true)
      stopRef.current = false
      setMetrics([])
      setSampleCount(samples.length)
      setMessage(`Training ${samples.length.toLocaleString()} positions on CPU…`)
      const next = await trainNnue(model, samples, 8, (metric) => setMetrics((current) => [...current, metric]), () => stopRef.current)
      updateModel(next)
      setMessage(stopRef.current ? `Paused with ${next.trainedExamples.toLocaleString()} training examples.` : `Training completed. ${next.trainedExamples.toLocaleString()} training examples seen.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Training failed.")
    } finally {
      setBusy(false)
    }
  }

  const downloadModel = () => {
    const blob = new Blob([JSON.stringify(model)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = `kc0-nnue-v${model.version}.json`
    anchor.click()
    URL.revokeObjectURL(url)
    setMessage("Versioned model file exported.")
  }

  const loadModel = async (file?: File) => {
    if (!file) return
    try {
      if (file.size > 5_000_000) throw new Error("Model file must be 5 MB or smaller.")
      const parsed: unknown = JSON.parse(await file.text())
      if (!validateNnueModel(parsed)) throw new Error("Incompatible model format or version.")
      updateModel(parsed)
      setMessage(`Loaded NNUE v${parsed.version}; ${parsed.trainedExamples.toLocaleString()} training examples recorded.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load model.")
    }
  }

  const importStockfishNetwork = async (file?: File) => {
    if (!file) return
    try {
      const network = await readStockfishNetwork(file)
      onStockfishNetworkChange(network, file.name)
      setStockfishMessage("")
    } catch (error) {
      setStockfishMessage(error instanceof Error ? error.message : "Could not read this network file.")
    }
  }

  const recent = metrics.at(-1)
  const chartConfig = {
    trainLoss: { label: "Training loss", color: "var(--chart-1)" },
    validationLoss: { label: "Validation loss", color: "var(--chart-2)" },
  }
  const tabs: { id: LabTab; title: string }[] = [
    { id: "neural", title: "Neural Lab" },
    { id: "gpu", title: "GPU Lab" },
    { id: "strength", title: "Strength Lab" },
  ]

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3" aria-label="Engine labs">
      <nav className="grid grid-cols-3 gap-1" aria-label="Engine labs">
        {tabs.map((item) => <Button key={item.id} className="h-11 px-2 text-xs" variant={tab === item.id ? "default" : "secondary"} onClick={() => setTab(item.id)} aria-pressed={tab === item.id}>{item.title}</Button>)}
      </nav>

      {tab === "neural" && <div className="flex flex-col gap-3">
        <div>
          <h2 className="text-sm font-semibold">Sparse NNUE · v{model.version}</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">Piece-square and king-relative features feed a 24-unit accumulator with ReLU and tanh output. Inference and training currently run on the browser CPU.</p>
        </div>
        <div className="flex flex-col gap-2 rounded-md border border-border p-3">
          <div>
            <h3 className="text-sm font-semibold">Stockfish 19 · Browser WASM</h3>
            <p className="text-xs leading-relaxed text-muted-foreground">A separate Stockfish engine runtime. Import its binary .nnue network; KC0 JSON models are not compatible.</p>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-border px-3 text-sm font-medium text-foreground hover:bg-muted">
            Load Stockfish .nnue network
            <input className="sr-only" type="file" accept=".nnue,application/octet-stream" onChange={(event) => { void importStockfishNetwork(event.target.files?.[0]); event.currentTarget.value = "" }} />
          </label>
          <p className="text-xs leading-relaxed text-muted-foreground" role="status" aria-live="polite">
            {stockfishStatus === "ready" ? `Ready · ${stockfishNetworkName ?? "network loaded"} · memory only` : stockfishStatus === "loading" ? `Loading ${stockfishNetworkName ?? "network"}…` : stockfishStatus === "error" ? "Runtime or network load failed; see the status message above." : "No Stockfish network loaded · files up to 64 MB"}
          </p>
          {stockfishMessage && <p className="text-xs leading-relaxed text-destructive" role="alert">{stockfishMessage}</p>}
          <p className="text-xs leading-relaxed text-muted-foreground">Stockfish Web is AGPL-3.0-or-later. <a className="underline underline-offset-2" href="/stockfish/LICENSE" target="_blank" rel="noreferrer">License</a> · <a className="underline underline-offset-2" href="https://github.com/lichess-org/stockfish-web/tree/f62acc0cea4da9635fcb27534c0a9cfac98862ff" target="_blank" rel="noreferrer">Corresponding source</a></p>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-md bg-muted p-2"><dt className="text-xs text-muted-foreground">Training positions</dt><dd className="font-mono">{model.trainedExamples.toLocaleString()}</dd></div>
          <div className="rounded-md bg-muted p-2"><dt className="text-xs text-muted-foreground">Dataset this run</dt><dd className="font-mono">{sampleCount.toLocaleString()}</dd></div>
          <div className="rounded-md bg-muted p-2"><dt className="text-xs text-muted-foreground">Classical score</dt><dd className="font-mono">{classicScore}</dd></div>
          <div className="rounded-md bg-muted p-2"><dt className="text-xs text-muted-foreground">Neural score</dt><dd className="font-mono">{neuralScore}</dd></div>
        </dl>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">Labeled PGN games
          <textarea value={pgn} onChange={(event) => setPgn(event.target.value)} rows={5} placeholder={'[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0'} className="w-full rounded-md border border-input bg-background p-2 font-mono text-base text-foreground" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <Button className="h-11" onClick={train} disabled={busy || !pgn.trim()}>{busy ? "Training…" : "Train 8 epochs"}</Button>
          <Button className="h-11" variant="secondary" onClick={() => { stopRef.current = true }} disabled={!busy}>Pause training</Button>
          <Button className="h-11" variant="outline" onClick={downloadModel}>Export model</Button>
          <label className="flex h-11 cursor-pointer items-center justify-center rounded-md border border-border px-3 text-sm hover:bg-muted">Import model<input className="sr-only" type="file" accept="application/json,.json" onChange={(event) => { void loadModel(event.target.files?.[0]); event.currentTarget.value = "" }} /></label>
        </div>
        {recent && <div className="flex flex-col gap-1 text-xs" aria-live="polite">
          <div className="flex justify-between"><span>Epoch {recent.epoch}/8</span><span>{recent.samplesPerSecond} positions/s</span></div>
          <div className="h-2 overflow-hidden rounded bg-muted"><div className="h-full bg-primary transition-[width]" style={{ width: `${recent.epoch / 8 * 100}%` }} /></div>
          <p>Train loss {recent.trainLoss.toFixed(4)} · Validation {recent.validationLoss.toFixed(4)} · sign accuracy {(recent.validationAccuracy * 100).toFixed(0)}% · LR {recent.learningRate.toFixed(3)}{recent.overfitting ? " · validation loss rose three epochs in a row" : ""}</p>
        </div>}
        {metrics.length > 1 && <div>
          <h3 className="mb-1 text-xs font-medium text-muted-foreground">Loss by epoch</h3>
          <ChartContainer config={chartConfig} className="h-40 w-full aspect-auto" aria-label="Training and validation loss chart">
            <LineChart data={metrics} accessibilityLayer margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="epoch" tickLine={false} axisLine={false} tickMargin={6} />
              <YAxis width={34} tickLine={false} axisLine={false} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Line dataKey="trainLoss" type="monotone" stroke="var(--color-trainLoss)" strokeWidth={2} dot={false} />
              <Line dataKey="validationLoss" type="monotone" stroke="var(--color-validationLoss)" strokeWidth={2} dot={false} />
            </LineChart>
          </ChartContainer>
        </div>}
        <p role="status" className="text-xs leading-relaxed text-muted-foreground">{message}</p>
      </div>}

      {tab === "gpu" && <div className="flex flex-col gap-3">
        <div><h2 className="text-sm font-semibold">Hardware runtime</h2><p className="text-xs leading-relaxed text-muted-foreground">This app is a browser-based TypeScript port. It does not bundle PyTorch or CUDA.</p></div>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-md bg-muted p-2"><dt className="text-xs text-muted-foreground">Selected device</dt><dd>CPU · JavaScript</dd></div>
          <div className="rounded-md bg-muted p-2"><dt className="text-xs text-muted-foreground">GPU training</dt><dd>Unavailable</dd></div>
          <div className="rounded-md bg-muted p-2"><dt className="text-xs text-muted-foreground">GPU memory</dt><dd>Not exposed</dd></div>
          <div className="rounded-md bg-muted p-2"><dt className="text-xs text-muted-foreground">Last measured speed</dt><dd>{recent ? `${recent.samplesPerSecond} pos/s` : "No training run"}</dd></div>
        </dl>
        <p className="text-xs leading-relaxed text-muted-foreground">Training is mini-batched with yielding between batches so the interface can remain responsive. Device speed shown above is measured from the actual latest CPU epoch; no GPU utilization or CUDA performance is claimed.</p>
      </div>}

      {tab === "strength" && <div className="flex flex-col gap-3">
        <div><h2 className="text-sm font-semibold">Verified strength</h2><p className="text-xs leading-relaxed text-muted-foreground">Only measured engine runs are reported. No opponent engine or tournament harness is bundled with this browser port, so rating estimates are intentionally unavailable.</p></div>
        <div className="grid grid-cols-2 gap-2"><Button className="h-11" variant="secondary" onClick={onTests}>Run engine tests</Button><Button className="h-11" variant="secondary" onClick={onBenchmark}>Run search benchmark</Button></div>
        {report && <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-2 font-mono text-xs" aria-live="polite">{report}</pre>}
        <p className="text-xs leading-relaxed text-muted-foreground">Search nodes and perft throughput are not Elo. Stockfish/LCZero matches, PGN tournament records, Glicko and SPRT remain unsupported in this port.</p>
      </div>}
    </section>
  )
}
