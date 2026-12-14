# Threat model

OWASP ASVS and NIST SSDF were used as references. This is not a certification.

**Assets:** customer, job and money details in the vault; the notes' correctness.
**Trusted:** the signed-in person and their computer. **Not trusted:** web pages in the browser,
other machines, and the text inside notes (it can come from emails, documents or an AI).

| Threat | Defence | Left over |
|---|---|---|
| Another machine on the network reads the dashboard | listens on 127.0.0.1 only, not configurable | — |
| A website reaches it through the browser (DNS rebinding) | Host must be 127.0.0.1 or localhost | — |
| A website triggers a save | Origin must match, per-start token, JSON only, no CORS | — |
| Note text runs as script | all text escaped; small Markdown renderer; only http(s) links; CSP with no inline script | a note can still show a misleading web link |
| Note text names a file outside the vault | no file path is built from note text; saves are allow-listed; links skipped | — |
| Oversized or broken input | 32 KB request limit, 2 MB note limit, timeouts | a vault with very many large notes uses much memory |
| Sensitive text in logs | logs hold codes, paths and times only | file names include job names |
| Tampered install or update files | no downloads at install; a signing check exists (Ed25519) but **no signing key has been made (decided 2026-12-13)**, so updates are not verified | hand updates over yourself from a trusted source. Make and safeguard a key before sending updates any other way |
| Another **user account** on the same computer | pages and saves need a random key kept in the owner's profile, given to the browser by the desktop icon | the icon only gives the key to a program that proves it can read it, but a program run by another account that holds the port could still collect the cookie from an open tab |
| Another **program run by the same person** | not defended | it can read the vault files directly anyway. Browsers send the cookie to any local port, so a local web server the person visits would receive it |

The person filters (Everyone / Amos / Zack) are for convenience, not permission.
The dashboard sends nothing to the internet. "Edit & send" and "Ask in Claude" open Gmail or
Claude in the browser, where the person decides what to send. The Gmail link carries the draft in
the address, so it appears in that browser's history.
