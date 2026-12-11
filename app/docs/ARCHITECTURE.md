# Architecture and data safety

```
OneDrive vault ──read──> lib/vault ──> lib/model ──> web/pages ──> browser (this computer only)
      ^                                                              │
      └──────────── lib/writeback <── lib/server (2 POST routes) <───┘
```

| Part | Job |
|---|---|
| `lib/frontmatter`, `lib/notes`, `lib/dates` | parse notes; Central Time |
| `lib/vault` | scan the vault, cache unchanged files, report problems and conflict copies |
| `lib/model` | what is overdue, upcoming, filtered, searched |
| `lib/conflicts` | the one rule for spotting a second copy of a note |
| `lib/writeback` | the only code that changes notes |
| `lib/server`, `lib/config`, `lib/log` | loopback web server, settings, small logs |
| `web/`, `public/` | pages (escaped on the server), refresh and undo script, styles |
| `scripts/` | install and update, supervisor (one copy, restart with backoff), restore, release signing |

The vault is the only store. There is no database. A file watcher plus an age check triggers a
re-read; the page asks for a version number every 5 seconds and swaps content in place.

## What protects the notes
A save changes one checkbox character or one `status:` value, and only in
`Jobs/Active|Pre-Construction/<job>/Logs|Outreach/*.md`.

1. Saving is off unless `allowSaves` is true.
2. The request must carry the access key cookie and page token, and the path must be a real file
   inside the vault, reached through no link or junction.
3. The request says the wanted state and the exact line the person saw; it is not a toggle.
4. Refused if the note changed, has a conflict copy, was edited in the last 15 seconds by someone
   else, or is not clean UTF-8.
5. The old note is backed up outside the vault. Without a backup nothing is written.
6. Written to a temporary file, flushed, re-compared, then renamed over the note and read back.
7. Saves run one at a time. Line endings, byte-order mark and every other byte are preserved.
8. Later, if a saved line has gone back to its old text, the page says the change was replaced.

Any `name-SOMETHING.md` beside `name.md` pauses saving on both, because OneDrive adds the other
computer's name, which can be anything. This can flag two ordinary notes; rename one to clear it.

## What this cannot protect
Two computers changing the same note before OneDrive syncs. No program on one computer can lock
a file on the other. OneDrive may keep both copies (the dashboard shows this and pauses saving)
or keep one (step 8 notices only on the computer that lost, for 3 days). There is also a very
short gap between the last comparison and the rename in which another program's write on the
same computer would be overwritten; the backup holds the earlier text, not that write.
"Saved" always means saved on this computer.
