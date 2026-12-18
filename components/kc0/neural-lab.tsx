"use client"

import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import { Position, SearchEngine, type SearchStats } from "@/lib/kc0/engine"
import { createNnueModel, evaluateNnueSamples, evaluateNnueWhite, samplesFromPgn, trainNnue, validateNnueModel, type NnueModel, type NnueSample, type TrainingMetrics } from "@/lib/kc0/nnue"
import { readStockfishNetwork } from "@/lib/kc0/stockfish"
import { listModels, loadPreference, saveModel, savePreference, type ModelRecord } from "@/lib/kc0/persistence"
import { downloadTextFile } from "@/lib/kc0/download"

type LabTab = "neural" | "gpu" | "strength"
type Props = {
  fen: string
  onModelChange: (model: NnueModel | null) => void
  onStockfishNetworkChange: (network: ArrayBuffer, fileName: string) => void
  stockfishStatus: "idle" | "loading" | "ready" | "error"
  stockfishNetworkName: string | null
  stockfishMetadata: { engineName: string | null; author: string | null; options: { name: string; type: string; defaultValue?: string; min?: number; max?: number }[]; resourceSettings: string[] } | null
  onTests: () => void
  onBenchmark: () => void
  report: string
  searchStats: SearchStats | null
  searchPv: string
}

export function NeuralLab({ fen, onModelChange, onStockfishNetworkChange, stockfishStatus, stockfishNetworkName, stockfishMetadata, onTests, onBenchmark, report, searchStats, searchPv }: Props) {
  const [tab, setTab] = useState<LabTab>("neural")
  const [model, setModel] = useState<NnueModel>(() => createNnueModel())
  const [stableModel, setStableModel] = useState<NnueModel | null>(null)
  const [stableModelId, setStableModelId] = useState<string | null>(null)
  const [savedModels, setSavedModels] = useState<ModelRecord[]>([])
  const [validationSamples, setValidationSamples] = useState<NnueSample[]>([])
  const [pgn, setPgn] = useState("")
  const [sampleCount, setSampleCount] = useState(0)
  const [metrics, setMetrics] = useState<TrainingMetrics[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("No model trained yet. Weights are initialized deterministically.")
  const [stockfishMessage, setStockfishMessage] = useState("")
  const stopRef = useRef(false)
  const classicScore = new SearchEngine().evaluateWhite(new Position(fen))
  const neuralScore = evaluateNnueWhite(new Position(fen), model)

  useEffect(() => {
    let active = true
    const loadStoredModels = async () => {
      try {
        const [records, selectedStableId] = await Promise.all([
          listModels(),
          loadPreference<string>("kc0-stable-model-id", ""),
        ])
        const selected = records.find((record) => record.id === selectedStableId && record.status === "stable" && validateNnueModel(record.model))
        if (!active) return
        setSavedModels(records.sort((a, b) => b.savedAt.localeCompare(a.savedAt)))
        if (selected && validateNnueModel(selected.model)) {
          setStableModel(selected.model)
          setStableModelId(selected.id)
        } else {
          const baseline: ModelRecord = {
            id: "kc0-stable-bootstrap-v1",
            version: model.version,
            savedAt: new Date().toISOString(),
            status: "stable",
            name: "KC0 deterministic baseline",
            benchmarkSummary: "Untrained deterministic initialization; not a strength claim.",
            model,
          }
          await saveModel(baseline)
          await savePreference("kc0-stable-model-id", baseline.id)
          if (!active) return
          setSavedModels((current) => [baseline, ...current.filter((record) => record.id !== baseline.id)])
          setStableModel(baseline.model as NnueModel)
          setStableModelId(baseline.id)
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "Could not restore model checkpoints.")
      }
    }
    void loadStoredModels()
    return () => { active = false }
  }, [])

  const updateModel = (next: NnueModel) => {
    setModel(next)
    onModelChange(next)
  }

  const train = async () => {
    try {
      const samples = samplesFromPgn(pgn)
      if (samples.length < 4) throw new Error("The PGN must contain at least four moves.")
      const holdoutCount = samples.length >= 6 ? Math.max(2, Math.ceil(samples.length * 0.15)) : 0
      const trainingSamples = holdoutCount ? samples.slice(0, -holdoutCount) : samples
      const heldOut = holdoutCount ? samples.slice(-holdoutCount) : []
      setValidationSamples(heldOut)
      setBusy(true)
      stopRef.current = false
      setMetrics([])
      setSampleCount(samples.length)
      setMessage(`Training ${trainingSamples.length.toLocaleString()} positions on CPU${heldOut.length ? ` · ${heldOut.length} positions held out for promotion checks` : " · dataset too small for a separate promotion holdout"}…`)
      const next = await trainNnue(model, trainingSamples, 8, (metric) => setMetrics((current) => [...current, metric]), () => stopRef.current)
      updateModel(next)
      setMessage(stopRef.current ? `Paused with ${next.trainedExamples.toLocaleString()} training examples.` : `Training completed. ${next.trainedExamples.toLocaleString()} training examples seen.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Training failed.")
    } finally {
      setBusy(false)
    }
  }

  const downloadModel = async () => {
    try {
      await downloadTextFile(`kc0-nnue-v${model.version}.json`, JSON.stringify(model), "application/json")
      setMessage("Versioned model file exported.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export this model.")
    }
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

  const saveExperimental = async () => {
    try {
      const record: ModelRecord = {
        id: `experiment-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        version: model.version,
        savedAt: new Date().toISOString(),
        status: "experimental",
        name: `NNUE experiment · ${model.trainedExamples.toLocaleString()} examples`,
        benchmarkSummary: validationSamples.length ? `Held-out MSE ${evaluateNnueSamples(model, validationSamples).toFixed(6)} on ${validationSamples.length} PGN positions. Not a strength rating.` : "No separate held-out set; not eligible for stable promotion.",
        model,
      }
      await saveModel(record)
      setSavedModels((current) => [record, ...current])
      setMessage("Experimental snapshot saved. It does not replace the stable checkpoint or affect arena configuration.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save experimental snapshot.")
    }
  }

  const promoteToStable = async () => {
    if (!stableModel || validationSamples.length < 2) {
      setMessage("A separate held-out set of at least two positions is required before promotion.")
      return
    }
    try {
      const candidateLoss = evaluateNnueSamples(model, validationSamples)
      const stableLoss = evaluateNnueSamples(stableModel, validationSamples)
      if (candidateLoss > stableLoss) throw new Error(`Promotion blocked: candidate held-out MSE ${candidateLoss.toFixed(6)} regresses against stable ${stableLoss.toFixed(6)}.`)
      const record: ModelRecord = {
        id: `stable-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        version: model.version,
        savedAt: new Date().toISOString(),
        status: "stable",
        name: `Stable checkpoint · ${model.trainedExamples.toLocaleString()} examples`,
        benchmarkSummary: `Promoted after non-regressing held-out MSE ${candidateLoss.toFixed(6)} vs ${stableLoss.toFixed(6)} on ${validationSamples.length} PGN positions. One dataset is not a calibrated strength claim.`,
        model,
      }
      await saveModel(record)
      await savePreference("kc0-stable-model-id", record.id)
      setStableModel(model)
      setStableModelId(record.id)
      setSavedModels((current) => [record, ...current])
      setMessage("New stable checkpoint saved. The previous stable snapshot remains available for rollback.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not promote this model.")
    }
  }

  const restoreStable = () => {
    if (!stableModel) return
    updateModel(stableModel)
    setMessage(`Restored stable checkpoint ${stableModelId ?? "baseline"}; experimental snapshots remain unchanged.`)
  }

  const loadCheckpoint = (record: ModelRecord) => {
    if (!validateNnueModel(record.model)) {
      setMessage("Saved checkpoint is incompatible with this NNUE version.")
      return
    }
    updateModel(record.model)
    setMessage(`Loaded ${record.status} checkpoint: ${record.name}.`)
  }

  const setCheckpointStable = async (record: ModelRecord) => {
    if (!validateNnueModel(record.model)) return
    await savePreference("kc0-stable-model-id", record.id)
    setStableModel(record.model)
    setStableModelId(record.id)
    setSavedModels((current) => current.map((item) => item.id === record.id ? { ...item, status: "stable" } : item))
    setMessage(`Stable pointer moved to ${record.name}; older checkpoints remain available.`)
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

  const loadBundledStockfishNetwork = async () => {
    try {
      setStockfishMessage("")
      const response = await fetch("/stockfish/nn-61e7af4bb97d.nnue")
      if (!response.ok) throw new Error(`Could not load the bundled network (${response.status}).`)
      const buffer = await response.arrayBuffer()
      const file = new File([buffer], "nn-61e7af4bb97d.nnue", { type: "application/octet-stream" })
      const network = await readStockfishNetwork(file)
      onStockfishNetworkChange(network, "Stockfish 19 smallnet · bundled")
    } catch (error) {
      setStockfishMessage(error instanceof Error ? error.message : "Could not load the bundled Stockfish network.")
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
            <p className="text-xs leading-relaxed text-muted-foreground">The bundled Stockfish 19 smallnet build has its matching binary network included. Load it here, or import another compatible .nnue file; KC0 JSON models use a different format.</p>
          </div>
          <Button className="min-h-11" variant="secondary" onClick={() => void loadBundledStockfishNetwork()} disabled={stockfishStatus === "loading"}>
            Load bundled Stockfish 19 network
          </Button>
          <label className="flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-border px-3 text-sm font-medium text-foreground hover:bg-muted">
            Import another Stockfish .nnue network
            <input className="sr-only" type="file" accept=".nnue,application/octet-stream" onChange={(event) => { void importStockfishNetwork(event.target.files?.[0]); event.currentTarget.value = "" }} />
          </label>
          <p className="text-xs leading-relaxed text-muted-foreground" role="status" aria-live="polite">
            {stockfishStatus === "ready" ? `Ready · ${stockfishNetworkName ?? "network loaded"} · memory only` : stockfishStatus === "loading" ? `Loading ${stockfishNetworkName ?? "network"}…` : stockfishStatus === "error" ? "Runtime or network load failed; see the status message above." : "No Stockfish network loaded · files up to 64 MB"}
          </p>
          {stockfishMessage && <p className="text-xs leading-relaxed text-destructive" role="alert">{stockfishMessage}</p>}
          {stockfishMetadata && <dl className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-border/70 pt-2 text-xs">
            <dt className="text-muted-foreground">UCI engine</dt><dd className="truncate text-right">{stockfishMetadata.engineName ?? "Name not reported"}</dd>
            <dt className="text-muted-foreground">Author</dt><dd className="truncate text-right">{stockfishMetadata.author ?? "Not reported"}</dd>
            <dt className="text-muted-foreground">Options detected</dt><dd className="text-right">{stockfishMetadata.options.length}</dd>
            <dt className="text-muted-foreground">Resource limits</dt><dd className="text-right">{stockfishMetadata.resourceSettings.join(" · ") || "Engine defaults"}</dd>
          </dl>}
          <p className="text-xs leading-relaxed text-muted-foreground">Stockfish Web is AGPL-3.0-or-later. <a className="underline underline-offset-2" href="/stockfish/LICENSE" target="_blank" rel="noreferrer">License</a> · <a className="underline underline-offset-2" href="https://github.com/lichess-org/stockfish-web/tree/f62acc0cea4da9635fcb27534c0a9cfac98862ff" target="_blank" rel="noreferrer">Corresponding source</a></p>
        </div>
        <div className="flex flex-col gap-2 rounded-md border border-border p-3" aria-label="Engine compatibility">
          <div><h3 className="text-sm font-semibold">Engine compatibility</h3><p className="text-xs leading-relaxed text-muted-foreground">Only the bundled Stockfish WASM runtime can execute in this browser build. Native executable imports and launches are intentionally unavailable without a trusted local runner.</p></div>
          <ul className="flex flex-col gap-1 text-xs leading-relaxed">
            <li className="flex justify-between gap-2"><span>Stockfish 19 WASM</span><span className="text-right text-muted-foreground">{stockfishStatus === "ready" ? "UCI ready" : "Bundled · needs compatible .nnue"}</span></li>
            <li className="flex justify-between gap-2"><span>Lc0</span><span className="text-right text-muted-foreground">Not integrated · executable + weights required</span></li>
            <li className="flex justify-between gap-2"><span>Berserk, Ethereal, RubiChess, Koivisto</span><span className="text-right text-muted-foreground">Not integrated · native UCI runner required</span></li>
            <li className="flex justify-between gap-2"><span>Mittens 0.8</span><span className="text-right text-muted-foreground">Optional browser WASM engine · embedded NNUE</span></li>
            <li className="flex justify-between gap-2"><span>Torch</span><span className="text-right text-muted-foreground">Excluded · no authorized standalone integration</span></li>
          </ul>
        </div>
        <div className="flex flex-col gap-2 rounded-md border border-border p-3">
          <div><h3 className="text-sm font-semibold">KC0 V4.1 live search</h3><p className="text-xs leading-relaxed text-muted-foreground">Measured from the latest completed KC0 alpha-beta search; external engine counters are not inferred.</p></div>
          {searchStats ? <>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Completed depth</dt><dd>{searchStats.depth} / selective {searchStats.seldepth}</dd>
              <dt className="text-muted-foreground">Nodes · NPS</dt><dd>{searchStats.nodes.toLocaleString()} · {searchStats.nps.toLocaleString()}</dd>
              <dt className="text-muted-foreground">Search time</dt><dd>{(searchStats.ms / 1000).toFixed(2)}s</dd>
              <dt className="text-muted-foreground">TT hits · entries</dt><dd>{searchStats.ttHits.toLocaleString()} · {searchStats.hashEntries.toLocaleString()}</dd>
              <dt className="text-muted-foreground">TT cutoffs · evictions</dt><dd>{searchStats.ttCutoffs.toLocaleString()} · {searchStats.ttEvictions.toLocaleString()}</dd>
              <dt className="text-muted-foreground">TT history mismatches</dt><dd>{searchStats.ttContextMisses.toLocaleString()}</dd>
              <dt className="text-muted-foreground">Aspiration retries</dt><dd>{searchStats.aspirationResearches.toLocaleString()}</dd>
              <dt className="text-muted-foreground">LMR reductions</dt><dd>{searchStats.lmrReductions.toLocaleString()}</dd>
              <dt className="text-muted-foreground">SEE prunes</dt><dd>{searchStats.seePrunes.toLocaleString()}</dd>
              <dt className="text-muted-foreground">Verification searches · total NMP cutoffs</dt><dd>{searchStats.nullMoveVerifications.toLocaleString()} · {searchStats.nullMovePrunes.toLocaleString()}</dd>
            </dl>
            <p className="break-words font-mono text-xs leading-relaxed text-muted-foreground">PV · {searchPv || "—"}</p>
          </> : <p className="text-xs leading-relaxed text-muted-foreground">Unavailable until KC0 alpha-beta completes a search. Neural confidence and hybrid weights are not calibrated, so they are not reported as real metrics.</p>}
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
        <div className="flex flex-col gap-3 rounded-md border border-border/70 bg-background/60 p-3">
          <div><h3 className="text-sm font-semibold">Stable / experimental checkpoints</h3><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Training creates an experimental model only. Promotion requires a separate held-out PGN slice that improves against the pinned stable checkpoint. Arena matches remain classical and do not use experimental weights.</p></div>
          <p className="text-xs text-muted-foreground">Stable: {stableModelId ? savedModels.find((record) => record.id === stableModelId)?.name ?? "saved checkpoint" : "loading baseline…"} · held-out positions: {validationSamples.length}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button className="h-10" variant="outline" onClick={() => void saveExperimental()} disabled={!model.trainedExamples}>Save experiment</Button>
            <Button className="h-10" onClick={() => void promoteToStable()} disabled={!stableModel || validationSamples.length < 2}>Promote if verified</Button>
            <Button className="h-10 col-span-2" variant="secondary" onClick={restoreStable} disabled={!stableModel}>Restore stable checkpoint</Button>
          </div>
          {savedModels.length > 0 && <ul className="flex max-h-48 flex-col gap-2 overflow-auto">
            {savedModels.slice(0, 8).map((record) => <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-border/70 p-2 text-xs">
              <span className="min-w-0 flex-1"><b>{record.status}</b> · {record.name}<span className="block text-muted-foreground">{record.benchmarkSummary}</span></span>
              <div className="flex gap-2"><Button className="h-8" variant="outline" onClick={() => loadCheckpoint(record)}>Load</Button>{record.status === "stable" && record.id !== stableModelId && <Button className="h-8" variant="outline" onClick={() => void setCheckpointStable(record)}>Rollback stable</Button>}</div>
            </li>)}
          </ul>}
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
