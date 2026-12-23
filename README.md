# dsh-session-janitor

DeepSeek Harness plugin for session storage governance with a lightweight sidebar Trash entry.

- Tools: `janitor_scan`, `janitor_slim`, `janitor_prune`, `janitor_trash_list`, `janitor_restore`
- Sidebar Trash UI: injects a compact `回收站` / `Trash` button into the left sidebar `会话` header row (between the label and the search/filter/new-folder icons), opening a modal overlay to inspect, filter, restore, delete, or empty trash buckets via authenticated `/api/dsh-session-janitor/trash*` routes.
- Defaults to `dryRun: true`: previews only. Set `dryRun: false` in the plugin configuration before passing `apply: true`.
- Protects sessions listed by the session service and files modified within `activeGuardMinutes`.
- Backups and deleted sessions go to `$DSH_HOME/storages/dsh-session-janitor-trash/`, kept for `trashRetentionDays` (default 7).
- Large tool outputs are offloaded to `$DSH_HOME/storages/dsh-session-janitor-offloaded/`.

Limitations: only files under `$DSH_HOME/sessions/` matching `*.jsonl` or `*.jsonl.zstd` are processed; zstd support requires Node.js with `zlib.zstdDecompressSync`/`zstdCompressSync`. The plugin does not delete SQLite index rows; restart DSH if a removed/restored session list does not refresh immediately in the sidebar.
