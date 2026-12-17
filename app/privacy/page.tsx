import type { Metadata } from "next"
import { InfoPageShell, InfoSection } from "@/components/kc0/info-page-shell"

export const metadata: Metadata = {
  title: "KC0 Privacy Policy",
  description: "How KC0 handles browser-local chess games and settings, website analytics, and privacy choices.",
  alternates: { canonical: "/privacy" },
}

export default function PrivacyPage() {
  return (
    <InfoPageShell
      eyebrow="Privacy notice · Effective December 17, 2026"
      title="Your games stay on your device."
      summary="This notice describes the KC0 web app and its iOS app build, based on the application code reviewed for version 1.0.1. The public website also has a Vercel Analytics integration; the disclosure below distinguishes website analytics from chess data stored locally."
    >
      <aside className="rounded-xl border border-border bg-card p-5 text-sm leading-relaxed text-card-foreground" aria-label="Important privacy summary">
        KC0 has no account sign-in, cloud game database, or online multiplayer service in the reviewed implementation. Games, analysis records, models, and preferences are saved in browser/app IndexedDB. The production website includes Vercel Analytics; its collection status is controlled by the Vercel project configuration.
      </aside>

      <InfoSection id="data-collected" title="Information handled by KC0">
        <p>The app code does not request account details, email addresses, names, or contact information. It does not implement account registration, online multiplayer, advertising profiles, or a cloud-synced game service.</p>
        <p>When you use the app, data you create or import can include chess moves, FEN positions, PGN games, player/opponent names entered in game records, game results, engine and search settings, review notes/metrics, tournament records, model data, imported network names/fingerprints, and your preferences. This is app data, not an account profile.</p>
      </InfoSection>

      <InfoSection id="local-storage" title="Local storage and backups">
        <p>KC0 stores games, mistakes/reviews, models, matches, and preferences in IndexedDB under the KC0 app origin on your device. The app does not send those records to a KC0 server in the code reviewed. Imported Stockfish network bytes are used by the browser engine; match records may retain the network name and a SHA-256 fingerprint. Exported archives are JSON files downloaded at your request and remain under your control.</p>
        <p>IndexedDB data is not encrypted by KC0. Anyone with access to your unlocked device or browser profile may be able to access it. Exported backups are also not encrypted by the app; store and share them carefully.</p>
      </InfoSection>

      <InfoSection id="accounts" title="Accounts">
        <p>KC0 does not create or manage user accounts, passwords, or sign-in sessions in this implementation. There is therefore no KC0 account profile or account-deletion workflow. If account creation is added in a future release, an in-app account-deletion process and a revised privacy review will be required before release.</p>
      </InfoSection>

      <InfoSection id="online-play" title="Online play and sharing">
        <p>The reviewed app does not implement online multiplayer, server-hosted games, or automatic sharing of games. Game and tournament records are local to the browser/app installation unless you choose to export and share a backup, PGN, or other file yourself.</p>
      </InfoSection>

      <InfoSection id="analytics" title="Website analytics and third parties">
        <p>The site includes the Vercel Analytics component for production web builds. The linked Vercel project’s Web Analytics status response contains a resource ID but no enabled timestamp; based on Vercel’s documented status check, analytics collection is not currently confirmed as enabled. If it is enabled later, Vercel says its Web Analytics uses anonymous, aggregated page-view data and does not use third-party cookies or cross-site personal identifiers. Depending on configuration, data points can include timestamp, page URL, referrer, filtered query parameters, approximate location, device/OS/browser type and version, and a visitor hash that expires after 24 hours.</p>
        <p>Vercel hosts the website and operates Web Analytics when enabled. KC0 does not add custom analytics events in the reviewed code. Chess records and imported game contents are stored locally and are not sent as analytics event payloads by KC0. The app also loads its own code and engine assets from the KC0 site origin. The Vercel Analytics service is subject to Vercel’s privacy terms and retention practices.</p>
        <p>The iOS export configuration excludes the Vercel Analytics component. Operating-system, browser, network, and hosting providers may process technical information as part of delivering the app or website under their own terms. See <a className="text-foreground underline underline-offset-4" href="https://vercel.com/docs/analytics/privacy-policy" target="_blank" rel="noreferrer">Vercel’s Analytics privacy documentation</a> for its current data and retention details.</p>
      </InfoSection>

      <InfoSection id="retention" title="Retention and deletion">
        <p>Local app records remain in IndexedDB until you remove KC0’s browser/site data, clear the app’s stored data where the platform provides that control, or remove the app; browsers may also evict site data under their own storage policies. KC0 has no server-side game-record retention period because the reviewed app does not upload game records to its own backend. A backup file you export persists wherever you save or copy it; delete those copies separately.</p>
        <p>If Vercel Analytics is enabled, its anonymous analytics data is handled and retained by Vercel under the applicable project plan and Vercel terms. Vercel documents visitor hashes as expiring after 24 hours; aggregate reporting retention can vary by plan. The app operator has not independently verified the plan-specific retention window for this project.</p>
      </InfoSection>

      <InfoSection id="security" title="Security">
        <p>The deployed website is intended to be served over HTTPS. Engine work runs in browser workers, and app-created chess data remains within the device’s browser/app storage. These measures do not guarantee security: device access, browser extensions, malware, backups, or files you export can expose information. KC0 does not claim app-level encryption of local records or backups.</p>
      </InfoSection>

      <InfoSection id="privacy-rights" title="Your privacy choices and rights">
        <p>You can control locally saved KC0 information by exporting or removing it using your browser or device storage controls. Because there is no account and the app does not upload game records, there is no server account to access or erase. Rights concerning website analytics or other technical processing depend on your location and applicable law; a verified privacy contact and the app operator’s legal identity and jurisdiction have not yet been supplied.</p>
        <p>For privacy inquiries, use the support contact once it is published on the <a className="text-foreground underline underline-offset-4" href="/support">KC0 support page</a>. Until then, the contact channel is not configured. This notice is an implementation-based disclosure, not legal advice; the publisher should confirm it against its actual operations and applicable law before App Store submission.</p>
      </InfoSection>

      <p className="text-xs leading-relaxed text-muted-foreground">Reviewed for KC0 version 1.0.1 on December 17, 2026. If collection or storage behavior changes, this notice and the App Store privacy answers must be reviewed again.</p>
    </InfoPageShell>
  )
}
