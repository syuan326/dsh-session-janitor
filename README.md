# dsh-session-janitor

DeepSeek Harness plugin for session storage governance with a lightweight sidebar Trash entry.

- Tools: `janitor_scan`, `janitor_slim`, `janitor_prune`, `janitor_trash_list`, `janitor_restore`
- On DSH 0.4, choose **… → 放入回收站 / Move to Trash** on a session row. Confirm the title, then open **查看回收站 / View Trash** to restore it. This moves only that session, never sweeps other entries, and requests a sidebar refresh. The Host must support JSONL write reservations. A session with multiple log generations is left alone.
- On DSH 0.4, expand the sidebar (on mobile, open the sidebar drawer) and close sidebar search. Tap the trash icon beside Add workspace in the `sidebar.workspaces.header.action` slot to inspect, filter, restore, delete, or empty trash buckets via authenticated `/api/dsh-session-janitor/trash*` routes. The badge refreshes once a minute while visible and online, with backoff on failure. Opening Trash refreshes immediately.
- Defaults to `dryRun: true`: previews only. Set `dryRun: false` in the plugin configuration before passing `apply: true`.
- Protects sessions listed by the session service and files modified within `activeGuardMinutes`.
- Backups and deleted sessions go to `$DSH_HOME/storages/dsh-session-janitor-trash/`, kept for `trashRetentionDays` (default 7).
- Large tool outputs are offloaded to `$DSH_HOME/storages/dsh-session-janitor-offloaded/`.

Limitations: only files under `$DSH_HOME/sessions/` matching `*.jsonl` or `*.jsonl.zstd` are processed; zstd support requires Node.js with `zlib.zstdDecompressSync`/`zstdCompressSync`. Restoring a deleted session preserves the backup until cleanup and refuses to overwrite an existing log. If another tab still shows an old list, refresh it.
