# Installer and updater hardening — development only

## Findings from the existing release candidate
- Windows batch installer requires Node on PATH. The installed launcher and shortcuts use the Node executable that ran installation, so merely bundling a temporary executable is insufficient.
- First install insists on Jobs and Calendar in an existing vault. Do not silently fabricate a production vault or transfer developer data.
- Existing version staging, health check, manual rollback and separate configuration are useful; preserve them.
- Signing was explicitly disabled on December 11. Do not enable unattended network updates until a trusted release key is provisioned and package verification is mandatory.
- Windows startup uses an undocumented conhost switch; test on supported target Windows builds before delivery.

## Implementation sequence
1. Build a Windows x64 self-contained package from an explicit allowlist, with an official supported Node LTS binary verified against an independently trusted digest. Never include real vaults, configs, tokens or private signing keys.
2. Install the runtime at a stable per-user program path before invoking the existing installer; all launch, update and rollback tools must resolve that runtime, not PATH or temporary extraction locations. Validate architecture; fail visibly on unsupported machines.
3. First-run setup: select existing vault or explicitly enter a clearly marked sample/demo mode; explain missing folders; preserve existing configuration and require explicit consent to change it. Obsidian itself is not required to read Markdown.
4. Keep manual signed updates first. Before unattended updates, require an approved release endpoint, pinned release public key, signed manifest covering every executable and runtime, strict path and symlink validation, bounded downloads, update lock, and downgrade rejection. Never embed GitHub credentials in the client. Private repo distribution requires a separate approved approach.
5. Stage updates without touching the active version. Back up configuration and version pointer, verify all staged files, switch only after preflight, confirm exact version health, and restore prior version/configuration on failure. Prevent simultaneous install/update/rollback operations. Never write to or replace the live vault as part of updating.
6. Add a clear local log and recovery instructions. Keep old version until acceptance. Do not weaken Windows security protections.

## Release gates
- Clean Windows account with no Node, no Git and no Obsidian: installer succeeds with a legitimate vault.
- Install from Downloads, USB and paths containing spaces/non-ASCII; remove original installer and reboot: installed dashboard and tools still work.
- Existing install retains config and vault byte-for-byte across update and rollback.
- Reject missing, modified, unsigned, wrong-key, older and path-traversal packages before activation; verify offline behavior and interrupted downloads.
- Simulate failed startup, occupied port, interrupted install, simultaneous update and antivirus blocking; verify old version remains recoverable and errors are actionable.
- Verify standard-user install, startup after login, sleep/wake, battery, uninstall and reinstall on real Windows.
- Run existing tests plus new regression tests; independent review; supervised customer acceptance per RELEASE.md.

Do not merge or deploy until implementation and evidence are reviewed. No automatic GitHub update is authorized by this document alone.
