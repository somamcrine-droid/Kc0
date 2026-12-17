import type { Metadata } from "next"
import { InfoPageShell, InfoSection } from "@/components/kc0/info-page-shell"

export const metadata: Metadata = {
  title: "KC0 Support",
  description: "KC0 app information, troubleshooting, engine compatibility, and bug-reporting guidance.",
  alternates: { canonical: "/support" },
}

export default function SupportPage() {
  return (
    <InfoPageShell
      eyebrow="Help desk · KC0 1.0.1"
      title="Support for your chess workbench."
      summary="Find app details, solve common engine issues, and prepare a useful bug report. KC0 runs its chess analysis in your browser or app; support contact details are being finalized."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">App information</p>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Name</dt><dd className="font-medium text-card-foreground">KC0 (Kao Chess Zero)</dd>
            <dt className="text-muted-foreground">Version</dt><dd className="font-medium text-card-foreground">1.0.1</dd>
            <dt className="text-muted-foreground">Developer label</dt><dd className="font-medium text-card-foreground">Tonkao</dd>
            <dt className="text-muted-foreground">Platform</dt><dd className="font-medium text-card-foreground">Web and iOS app build</dd>
          </dl>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Before contacting support</p>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
            <li>Include your browser or iOS version and device model.</li>
            <li>Describe the steps that led to the issue and what you expected.</li>
            <li>Name the selected engine and any loaded network file.</li>
            <li>Share a short error message or minimal FEN/PGN only if it contains no private information.</li>
          </ul>
        </div>
      </div>

      <InfoSection id="troubleshooting" title="Troubleshooting">
        <ul className="list-disc space-y-2 pl-5">
          <li><strong className="font-medium text-foreground">The board or controls look incomplete:</strong> reload the app in a current browser with JavaScript enabled. Keep the page open while browser assets finish loading.</li>
          <li><strong className="font-medium text-foreground">Analysis is slow or stops:</strong> close other demanding tabs, try a shallower search, then reload. Browser memory and device speed affect engine performance.</li>
          <li><strong className="font-medium text-foreground">Stockfish is unavailable:</strong> choose a compatible Stockfish 19 NNUE network and wait for the engine status to confirm it is ready. The bundled small network is available in the app; imported networks must be compatible.</li>
          <li><strong className="font-medium text-foreground">A saved game or setting is missing:</strong> app data is stored in this browser/app installation. Check that you are using the same browser profile and have not cleared its site data. Export a backup before clearing storage.</li>
          <li><strong className="font-medium text-foreground">The page behaves unexpectedly after an update:</strong> reload the page. If the problem persists, include the app version, device/browser, and steps in your report.</li>
        </ul>
      </InfoSection>

      <InfoSection id="engines" title="Engine compatibility">
        <p>KC0’s own chess engine runs in the browser. Stockfish 19 is available as a WebAssembly engine and requires a compatible NNUE network for play and reference analysis. The bundled Stockfish small network is provided in-app; user-supplied networks are processed by the app and may be subject to size and format checks.</p>
        <p>Mittens 0.8 is also available as a browser WebAssembly engine. Engine options that are not integrated in this version are not supported, even if they appear in an older report or external engine list. No native executable can be launched by the web app.</p>
        <p>Engine features require a browser or app runtime with JavaScript, WebAssembly, and Web Worker support. Available performance varies by device, browser, and memory limits. The iOS app uses the app’s embedded web runtime.</p>
      </InfoSection>

      <InfoSection id="bug-reports" title="Report a bug">
        <p>Support email: <strong className="font-medium text-foreground">Not yet configured.</strong> A verified public support address has not been provided. Replace this placeholder with a monitored address before App Store release; no submission form is currently available.</p>
        <p>When reporting a bug, include the app version, device and operating-system version, browser version (for web), engine/network selection, a short reproduction sequence, and any visible error text. Remove personal information from screenshots, FEN/PGN, and exported backups before sharing.</p>
      </InfoSection>
    </InfoPageShell>
  )
}
