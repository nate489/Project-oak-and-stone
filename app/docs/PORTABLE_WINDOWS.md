# Building the offline Windows package

This change removes the separate Node installation for the packaged Windows x64 build. The
repository itself remains a developer source tree, not a ready-to-run customer download.

## Build on the Green Automations computer

1. Run the app tests. Obtain a currently supported official Node.js Windows x64 distribution.
   Verify the distribution against the publisher's authenticated checksum/signature before
   extracting it. Retain its license. Calculate SHA-256 of its extracted node.exe. Never use
   an executable supplied by the customer or a third-party mirror.
2. From app/, run:

       node scripts/package-windows.js /path/to/node.exe <verified-node-exe-sha256> /path/to/LICENSE /path/to/new-package

3. Zip the entire output directory (do not zip the repository or vault). Share through a
   trusted private handoff. The package contains only allowlisted application files, launchers,
   the runtime and its license. No customer notes, settings, GitHub tokens or private key.
4. Extract on a clean Windows x64 machine, double-click START HERE - Install Dashboard.bat,
   choose the vault and employee. Delete the extracted download after a successful install
   and verify the desktop icon, sign-in, restart, and installed tools still work.

The installer copies the runtime into a content-addressed directory under
%LOCALAPPDATA%\OakStoneDashboard\runtime. The selected runtime pointer is published after
successful install. Settings and vault are separate; rollback keeps previous runtimes.
Uninstall intentionally leaves runtimes beside retained settings and backups, avoiding a
Windows executable-in-use deletion. Runtime changes require a supervised trusted package
install; the normal installed Update tool continues to use its installed runtime.

GitHub does steps 1-3 by itself on every push to `ready-to-install`
(`.github/workflows/ready-to-install.yml`): tests on Windows, macOS and Linux, then the package.

## Updates and trust

Application update verification remains in the installed Update tool. For signed application
updates, use that installed tool rather than executing scripts from the new download.
Existing installations without a bundled runtime can migrate through a supervised trusted
package install. The bundled runtime SHA-256 detects damage, not publisher identity;
the package itself must be obtained via trusted handoff. The existing signing decision
remains unchanged, and this does not silently enable automatic internet updates.

The repository is private. Do not embed a GitHub token on the customer's computer.
A future unattended updater needs an owner-approved signed release channel, a pinned
public key, authenticated distribution (without a broad repo credential), bounded downloads,
staging and post-install health checks. Never execute a new package before verification.
No automatic publishing or deployment is part of this change.

## Release gates

- Clean Windows x64 standard-user install with no Node on PATH and no administrator access.
- Extract to a path with spaces; check startup, reboot and deletion of the download.
- Existing-install update retains employee, vault, settings and backups.
- Rejected/tampered package, disk-full/interrupted install, concurrent install, broken
  update rollback, and uninstall on real Windows.
- Test both client machines and OneDrive. Keep saves disabled.
- Runtime dependency and release signing policy reviewed before production use.

The new unit tests use fake executable bytes for filesystem behavior; they do not execute
a Windows binary or prove Windows compatibility. This branch is not a released installer.
