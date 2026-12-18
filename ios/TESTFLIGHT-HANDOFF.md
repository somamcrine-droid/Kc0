# KC0 1.0.2 — iOS build and TestFlight handoff

## Verified from this checkout

- Capacitor iOS project: present at `ios/App/App.xcodeproj` (Xcode project format, not a workspace).
- Bundle identifier: `com.tonkao.kc0`.
- App display name: `KC0` (`CFBundleDisplayName` and Capacitor app name).
- Release version: `1.0.2` (set in both Debug and Release project configurations); build number: `1` (both configurations). If App Store Connect already has build 1 for version 1.0.2, increase `CURRENT_PROJECT_VERSION` before archiving; every uploaded build number must be unique and higher than the previous upload for that version.
- Minimum iOS deployment target: iOS 16.0.
- Signing: automatic (`CODE_SIGN_STYLE = Automatic`). `DEVELOPMENT_TEAM` is not hard-coded; choose the correct team in Xcode.
- App icon catalog: present with a 1024 × 1024 PNG. Splash catalog and launch storyboard: present. The catalog uses universal iOS entries; review the icon and launch appearance on simulator/device before release.
- Capacitor plugins registered in `ios/App/CapApp-SPM/Package.swift` and generated `capacitor.config.json`: Filesystem, Keyboard, Share, SplashScreen, and StatusBar. All five also have matching installed `@capacitor/*` dependencies in `package.json`.
- Static web export: `.next-capacitor` and `www` contain identical 98 files. `www` and the iOS bundled `ios/App/App/public` content match for the checked export assets; Capacitor injects `cordova.js` and `cordova_plugins.js` into the native bundle during sync, so those two generated native files are expected there.
- Permission declarations: the current `Info.plist` has no camera, microphone, photo library, location, or contacts usage-description strings. The inspected app features use Filesystem/Share for export and Keyboard/StatusBar/SplashScreen for the shell; no runtime permission prompt is configured in the plist. Recheck the App Store privacy questionnaire and any third-party SDK/API behavior before submission.
- Signed archive: none found in the checkout. TestFlight upload: not verified and not claimed.

## Verification limits

This checkout is running on Linux and does not have `xcode` or `xcodebuild`. The `.xcodeproj` bundle exists and its project settings were inspected, but it has **not** been opened or built in Xcode. Xcode compatibility, Apple signing, archive generation, and App Store Connect/TestFlight upload all require a macOS host and an Apple Developer account. The Capacitor Swift package references native plugin packages through `node_modules/.pnpm`; dependencies must be installed on the Mac before opening/resolving the project.

## Clean macOS build preparation

Install Xcode from Apple and open it once to accept its license and install required iOS platform components. Install Node.js and Corepack (or a compatible pnpm 12.3.4 installation). In Terminal, from the repository root:

```sh
corepack enable
corepack prepare pnpm@12.3.4 --activate
pnpm install --frozen-lockfile
pnpm build:ios
open ios/App/App.xcodeproj
```

`pnpm build:ios` runs the production static export, stages the web output into `www`, and executes `cap sync ios`. It requires the project’s Node dependencies and a successful Next.js static export; no server environment variables are configured by this handoff. For a later sync after web changes, run `pnpm build:ios` again before archiving. To use the Capacitor CLI’s Xcode opener instead, run `pnpm cap:open:ios` from the repository root after dependency installation and sync.

The project is an `.xcodeproj`, not an `.xcworkspace`; open `ios/App/App.xcodeproj`. The Capacitor Swift Package Manager project uses local paths into `node_modules/.pnpm`, so do not open/resolve it before `pnpm install`. In Xcode, allow Swift Package Manager to resolve the local Capacitor packages. No CocoaPods command is configured or required by this repository’s current SPM project. The native shell bundles the static web app and local WASM chess engines; verify the generated worker, Stockfish WASM/network, and Mittens WASM are included in the export before release (the staging script checks required files).

## Apple Developer signing setup

1. Enroll in the Apple Developer Program and have an Account Holder/Admin invite the developer who will sign and distribute the app to the organization’s App Store Connect team, with the required app access/role.
2. Create or confirm the explicit App ID `com.tonkao.kc0` in Certificates, Identifiers & Profiles and enable only capabilities actually used by KC0. No special entitlement is configured by this project at present.
3. In Xcode, select the `App` project, then the `App` target → **Signing & Capabilities**. Keep **Automatically manage signing** enabled. Select the Apple Developer team that owns the App Store Connect app record and the `com.tonkao.kc0` App ID. Do not choose a personal team if the app belongs to an organization.
4. Sign in to Xcode using the authorized Apple ID through Xcode’s Accounts settings. Xcode should provision the development/distribution assets automatically for the selected team. Do not share Apple passwords, certificates, or private signing keys; never commit them to this repository.
5. If signing reports a bundle-ID or team conflict, confirm the correct team owns the App Store Connect record and explicit App ID, then resolve the mismatch in Xcode/Apple Developer tooling. Do not change the bundle identifier just to silence a signing error.

## Archive and TestFlight checklist

### Before archiving

- [ ] Build from the intended release commit after `pnpm install --frozen-lockfile` and `pnpm build:ios` complete successfully.
- [ ] Confirm `www` is freshly staged and `ios/App/App/public` is refreshed by `cap sync ios`.
- [ ] Open the project on macOS and let Xcode resolve the local Capacitor Swift packages.
- [ ] Confirm target `App`, bundle ID `com.tonkao.kc0`, version `1.0.2`, and a unique, increasing build number.
- [ ] Select the organization’s correct development team and confirm automatic signing has no errors.
- [ ] Select **Any iOS Device (arm64)** as the run destination, then choose **Product → Archive**.
- [ ] Inspect the archived app’s icon, launch screen, orientation, chess engine startup, offline behavior, game save/export/share, and privacy disclosures on supported devices.
- [ ] Review App Store Connect’s App Privacy answers, age rating, support URL, privacy-policy URL, description, screenshots, and export-compliance/encryption questions. Keep answers consistent with actual app behavior and third-party services. The project includes public privacy and support pages; verify their deployed URLs and final wording in App Store Connect.
- [ ] Confirm no secrets, debug-only configuration, or unintended development endpoints are packaged.

### Upload and distribute

1. In Xcode Organizer, select the intended archive and choose **Distribute App → App Store Connect → Upload**; follow validation and signing prompts. Alternatively, export/upload with Apple’s Transporter after exporting the archive from Xcode.
2. Wait for Apple processing to finish in App Store Connect → **Apps → KC0 → TestFlight**. Verify the exact version/build appears before calling it uploaded.
3. Complete any TestFlight compliance or beta review information requested by App Store Connect. Add internal testers first; add external testers only after required Beta App Review approval.
4. Invite testers through App Store Connect or a TestFlight public link. Include install instructions and a feedback channel, then test installation, first launch, offline behavior, board controls, engine operation, saved game flows, and supported device/iOS coverage.
5. Monitor tester feedback and crashes. For a replacement build, increment `CURRENT_PROJECT_VERSION`, rebuild, archive, and upload again. Do not reuse an uploaded build number.

## Outstanding manual steps / final status

- **Does the iOS project exist?** Yes — `ios/App/App.xcodeproj` is present.
- **Can Xcode open it?** Not verified. This Linux workspace has no Xcode; open and resolve the project on a Mac after installing dependencies.
- **Does a signed archive exist?** No archive was found in the repository; no signed archive has been created or verified.
- **Has a TestFlight build been uploaded?** Not verified; no upload is claimed.
- **Remaining:** run the clean macOS dependency/build/sync commands; open and resolve the Xcode project; choose the correct Apple Developer team; validate signing and the release build number; archive and inspect on device; upload via Organizer/Transporter; complete App Store Connect privacy/compliance/beta details; wait for processing and invite testers.
