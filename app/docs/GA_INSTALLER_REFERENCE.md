# Green Automations — reusable offline Windows deployment reference

Status: candidate, not approved for delivery. Oak & Stone is the first adapter. No installer EXE or Windows certification is claimed.

## Reusable architecture
- GA builds from a reviewed, immutable release revision. Package an allowlisted application and official, architecture-matched, supported Node.js runtime; no npm install on the customer's PC.
- Initial trusted USB handoff; copy runtime and versioned program to per-user local storage. No ongoing USB dependency, global PATH change, administrator requirement or customer credentials in packages.
- Keep application, configuration, customer files and backups separate. OneDrive is customer data transport, not an executable installation directory.
- One stable launcher, one supervisor, one local service. Start at sign-in, recover from crashes and verify service identity.
- Future updates are manually approved packages, verified by the installed updater against the pinned GA release key where configured. Never run an updater supplied by an untrusted package. Runtime upgrades are a separate reviewed operation.
- Preserve rollback and diagnostic tools; no silent data migrations or permission expansions.
- Adapt product name, storage paths, version manifest, preflight, startup registration, health check and uninstall logic for each future product. Do not copy Oak & Stone identity or vault assumptions into other projects.

## Build the initial USB folder
1. Obtain the official Windows node.exe for the target architecture and supported LTS release from nodejs.org; independently validate the published signed checksums and runtime license. Record provenance, architecture, version and hash. Use a supported build-host Node version.
2. Review the application, run the complete test suite, pin the revision and version. If using signing, provision the GA key offline and sign the approved app folder; never package its private key.
3. From the repository root:
   `node app/tools/usb-deploy.cjs build app /path/to/node.exe <verified-sha256> /path/to/new-output-folder`
4. Copy the resulting folder and the applicable runtime license/third-party notices to a clean USB. Verify its contents against the trusted build. The package's adjacent checksum is a corruption check, not independent authentication of the USB.
5. On the customer's Windows computer, as the intended normal user, open **Install Oak and Stone.bat**. This is currently a GA-operated batch installer, not a silent graphical Setup.exe. Select the local shared vault and employee. Verify successful installation, remove USB and restart.

## Oak & Stone connection checklist
- Customer signs in to their own OneDrive and Claude accounts; GA does not collect passwords or session tokens.
- Confirm both users have access to the same shared vault and choose Always keep on this device.
- Verify Jobs and Calendar folders, a harmless test note syncing in both directions, and conflict/offline behavior on synthetic data.
- Confirm Claude file access with the customer present, limited to approved vault folders; do not assume a subscription grants local access or automatically change Claude configuration.
- Keep saves off until real two-PC safety and acceptance gates pass. Do not disable Windows protections or OneDrive security policies.

## Acceptance gate for every GA product
- Fresh normal-user install with no global Node/PATH, space/Unicode paths, redirected profile and actual target Windows versions.
- USB removed: sign-in, reboot, sleep/wake, shortcut and every maintenance command work. No duplicate service, no unnecessary console during ordinary startup.
- Failed install, corrupt runtime, tampered package, interrupted update, failed stop/start, rollback and uninstall verified. Configuration/customer data byte-for-byte preserved; no wrong-service health success.
- Test on synthetic data, independently review, record exact revision and results, and obtain owner approval. Windows SmartScreen/antivirus and signing trust must be tested; never bypass safeguards.
- For a future branded GUI EXE, evaluate a maintained installer framework after this reference passes. Sign executable releases with the appropriate Windows code-signing process; app manifest signatures and Windows executable signing are distinct.

Known gaps: no GUI EXE, no automatic Claude configuration, no unattended OneDrive login, no independently verified Windows execution, no crash-safe update transaction yet. Existing signing decision remains in force unless GA explicitly authorizes key provisioning.
