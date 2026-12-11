# Reusing this for the next customer

This project is a local dashboard that reads a customer's Obsidian vault. To reuse it:

1. **Copy the project.** Copy the repository folder (or `git clone`) to a new name. Do not reuse
   the Oak & Stone GitHub repo for a different customer, and never copy a customer's real vault in.
2. **Change what is specific to Oak & Stone** (search the code for these words):
   - names and branding: "Oak & Stone", the logo `public/icon.svg`, the colours in `public/style.css`
   - people and aliases: `employees`, `nameAliases` ("Dad" shows as Amos) in `config.example.json`
   - the vault layout: folder names, item and log formats, in `lib/vault.js` and `lib/notes.js`
     (Jobs/Active|Pre-Construction|Finished, Logs, Outreach, `[owner:: ] [due:: ]` items)
   - the installer names and ids (`LABEL`, `TASK` in `scripts/install.js`, the `.bat`/`.command` files)
   - the support address for the Feedback button (`supportEmail`)
3. **Keep unchanged:** the safe-saving code (`lib/writeback.js`, `lib/conflicts.js`), the server
   checks (`lib/server.js`), the installer, roll back, restore and the tests. They are the reason
   this is safe.
4. **Test with made-up data**: `node sample/make-sample-vault.js "<folder>"`, then `npm test`.
5. **Run the checks** in `tools/qc/README.md`, then `docs/RELEASE.md` on the customer's real computer.
6. **Get the customer's real rulebook first** (their System Guide). Both the format and the
   people's names came from that for Oak & Stone.

Lessons from the first build:
- Ask early which computers and browsers they use (here: Windows, and Brave on one).
- Find out whether a dashboard is already running there and plan the switch.
- Saving stays off until a two-computer test passes.
- Never claim success without running it; the two review rounds found 40+ real defects.
