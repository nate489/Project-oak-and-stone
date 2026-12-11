# Sending an update (no automatic updates)

Updates are handed over by hand. The dashboard never connects to the internet.

1. Make and test the change: `npm test` must show 0 failed.
2. Raise `version` in `package.json` (an older or equal number is refused). Use `1.0.1`, `1.0.2`...
3. Commit and push to GitHub (keeps your master copy).
4. Copy the `app` folder (leave out `dev-data` and `node_modules`) and give it to them: a shared
   OneDrive folder, a download link or a USB stick.
5. On each computer, open **Update** from the installed tools folder
   (`versions/<number>/installers`), choose the new `app` folder.
6. Check the version on the **Settings** page. **Roll back** undoes it. Their vault and settings are never touched.

Signing (optional, off by default): `node scripts/release.js keygen <private key file>` once, then
`node scripts/release.js sign <private key file>` for each release. After a signed install every
update must be signed. Keep the private key out of the repository.

To try it without risk: `node tools/qc/rehearse.js`.
