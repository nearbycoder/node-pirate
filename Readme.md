# node-pirate

A fast, memory-safe terminal client written entirely in [Blood](https://blood-lang.org/) for discovering legal torrent metadata across API Bay and custom Pirate Bay proxy mirrors. Version 2.0.0 is a complete native Blood rewrite: a single ~3 MB compiled binary with zero runtime dependencies (no Node.js, no Bun, no npm), zero `unsafe` blocks, typed effects and capabilities, a retained-frame terminal UI, and first-class API proxy pool management.

Only search for and download content you have the legal right to access.

## What's new in 2.0.0 (The Blood Rewrite)

- **100% pure Blood native binary** — compiles with `blood build --release` into a self-contained ~3 MB executable with instant startup, no garbage collector, lexical ownership, and zero `unsafe` blocks
- **Native Blood TUI (`pkg/tui` + `pkg/terminal`)** — retained-frame dark ocean-teal interface with mouse clicks, hover states, scrolling, sortable column headers, details modal, help modal, OSC 52 clipboard support (with tmux/screen passthrough), and background worker threads via `WakeChannel`
- **API Proxy Pool Manager (`p` in TUI, `--fastest` globally, `endpoints --sort latency`)** — inspect every configured Pirate Bay proxy mirror live with latency bars, success/failure counters, one-key live health probing, and instant pinning of the fastest healthy mirror
- **Quick Trusted/VIP filter toggle (`t` in TUI)** — filter live rankings and searches to API-reported `trusted` and `vip` uploaders in one keystroke
- **Full CLI, scripting, and security parity** — preserves every subcommand, filter flag, JSON/JSONL/CSV/TSV export format, exit status (`0`, `1`, `2`, `3`), shell completion (`bash`, `zsh`, `fish`), offline `filter` mode, and all 1.0.1 security hardening guarantees

## Security hardening

- Torrent IDs are restricted to 1–20 ASCII digits before they reach terminal output or follow-up requests
- Remote text is length-bounded (`512` name, `128` username, `64` status, `32` IMDb, `64 KiB` description), HTML-entity decoded safely without crashing on malformed code points, and stripped of ANSI, OSC, C0/C1, and bidirectional formatting controls
- TUI text rendering uses `tui.View.text_untrusted` for zero-allocation terminal-hazard sanitization on every frame
- API responses are capped at 4 MiB, and result arrays are capped at 5,000 entries before parsing or sorting
- Redirects are followed manually for at most three hops and must remain on the configured endpoint's origin; cross-origin and credential-bearing redirects are rejected before being requested
- Endpoint credentials stay private, are decoded to HTTP Basic authorization headers, are redacted from public state, diagnostics, and JSON errors (including passwords containing `@` and oversized inputs), and require HTTPS except for loopback development (`localhost`, `*.localhost`, `127.x.x.x`, `[::1]`)
- CSV/TSV exports neutralize spreadsheet formula injection (`=`, `+`, `@`, `-`)
- No embedded downloader, tracker stack, or automatic magnet launching

The HTTP client uses Blood's built-in TLS provider. [Blood classifies its TLS implementation as pre-alpha and unaudited](https://github.com/anomalyco/blood/blob/v0.0.28/pkg/tls/README.md). Avoid using sensitive credentials or relying on it in production.

## Install

### Via npm (`npx` or global install)

```sh
npm install -g node-pirate
# or run directly
npx node-pirate search ubuntu
```

The npm package has zero dependencies and automatically downloads, SHA-256 verifies against `SHA256SUMS.txt`, and caches the matching prebuilt native Blood binary from GitHub Releases on first run.

### Quick install (standalone shell script, no Node required)

```sh
curl -fsSL https://raw.githubusercontent.com/nearbycoder/node-pirate/master/install.sh | sh
```

The installer downloads the prebuilt binary for Linux x86_64, Linux arm64, or macOS arm64 from GitHub Releases and verifies its SHA-256 checksum against `SHA256SUMS.txt` before installing to `~/.local/bin/node-pirate`.

### Build from source with Blood

Install Clang and [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28). From the repository root, the following script installs the compiler version pinned in `package.blood` for both local and CI builds.

```sh
sh .github/install-blood.sh
export PATH="$HOME/.blood/bin:$PATH"
```

Then fetch the locked packages, test, and build.

```sh
blood pkg fetch
blood check
blood test
mkdir -p dist "$HOME/.local/bin"
blood build node_pirate.main -o dist/node-pirate --release
install -m 755 dist/node-pirate ~/.local/bin/node-pirate
```

Create a starter configuration with `node-pirate config init`. Use `--config /path/to/config.json` to select its location; otherwise `NODE_PIRATE_CONFIG` or `$XDG_CONFIG_HOME/node-pirate/config.json` (`~/.config/node-pirate/config.json`) is used. Initialization creates missing directories and atomically refuses to overwrite an existing file.

## Shell completion

Load completion for the current shell session:

```sh
# Bash
source <(node-pirate completion bash)

# Zsh
source <(node-pirate completion zsh)

# Fish
node-pirate completion fish | source
```

With no argument, `node-pirate completion` infers Bash, Zsh, or Fish from `SHELL`. Completion is local and makes no API request. It supports both `--sort name` and `--sort=name`, comma-separated category/column lists, and stops suggesting options after `--`.

## Interactive interface

Launch the native Blood TUI:

```sh
node-pirate
node-pirate tui
node-pirate tui "ubuntu linux"
node-pirate tui --view week --category movies --sort date
node-pirate tui --view all --category tv --sort name --direction desc
node-pirate --fastest tui
```

The TUI also accepts all result filters, for example `node-pirate tui ubuntu --exclude beta --min-seeders 5 --trusted`. Filters persist across searches, category changes, and ranking views for that session.

The interactive interface requires both terminal input and output. A bare `node-pirate` invocation in a pipe or CI job prints command help instead of emitting terminal-control sequences; an explicit noninteractive `node-pirate tui` exits with status `1` and guidance to use `search`, `top`, or another command.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Enter` | Search from query, open selected torrent details, pin selected proxy, or activate focused modal action |
| `Space` | Activate focused sort reverse or modal action |
| `Tab` / `Shift+Tab` | Cycle through query, controls, sort header, and results; cycle actions inside details modal |
| `↑` / `↓`, `j` / `k`, `PgUp` / `PgDn`, `Home` / `End` | Navigate results or scroll modals |
| `←` / `→` on header | Sort by previous or next visible column |
| `/` | Focus the search query field |
| `c` / `Shift+C` | Cycle category forward or backward and reload |
| `s` / `Shift+S` | Cycle to next visible sort column / reverse active sort direction |
| `t` | Toggle Trusted/VIP uploader filter on/off |
| `r` | Force-refresh the current view, bypassing the 2-minute feed cache |
| `p` | Open the **API Proxy Pool Manager** (inspect mirrors, `r` probe all, `f` pin fastest, `Enter` pin selected) |
| `1` / `2` / `3` / `4` | Switch to All / Top 24h / Top week / Search |
| `m` | Copy the selected magnet URI via OSC 52 |
| `v` | Show the selected magnet link in the details modal |
| `u` | Copy the title-based IMDb search link while details modal is open |
| `?` / `F1` | Open the scrollable in-app help modal |
| `q` / `Esc` | Close active modal, or quit |

### Mouse controls

| Action | Result |
| --- | --- |
| Click `All`, `Top 24h`, `Top week`, or `Search` | Switch views |
| Click `Category` / `Trusted` | Cycle category or toggle Trusted/VIP filter |
| Click proxy badge in top-right header | Open the API Proxy Pool Manager |
| Click `Type`, `Name`, `Seeds`, `Leech`, `Size`, or `Date` | Sort by that column; click again to reverse |
| Click a result | Open its scrollable details modal |
| Right-click a result | Copy its magnet URI |
| Mouse wheel | Scroll results or active modal |
| Click backdrop or `Close` | Close active modal |

## Multiple API and proxy endpoints

The default data endpoint is `https://apibay.org/`. Add fallback mirrors by repeating `--endpoint`:

```sh
node-pirate \
  --endpoint https://primary.example/apibay/ \
  --endpoint https://backup.example/apibay/ \
  search ubuntu
```

Add `--fastest` to benchmark your configured pool and automatically pin the lowest-latency healthy proxy before running a command or opening the TUI:

```sh
node-pirate --fastest \
  --endpoint https://apibay.org/ \
  --endpoint https://mirror.example/apibay/ \
  top 24h --category movies
```

Or test and rank your entire proxy pool directly:

```sh
node-pirate endpoints --sort latency
node-pirate endpoints --json
node-pirate endpoints --strict
```

You can also configure endpoints via environment variables or `~/.config/node-pirate/config.json`:

```sh
export NODE_PIRATE_ENDPOINTS="https://apibay.org/,https://backup.example/apibay/"
export NODE_PIRATE_TIMEOUT_MS=5000
node-pirate config
```

```json
{
  "apiEndpoints": [
    "https://apibay.org/",
    "https://backup.example/apibay/"
  ],
  "requestTimeoutMs": 8000
}
```

Precedence: CLI flags > environment variables > config file > built-in defaults.

## Command mode

```sh
# Human-readable search & rankings
node-pirate search "ubuntu linux" --category applications --sort seeders --limit 20
node-pirate search ubuntu linux --limit 20
node-pirate top 24h --category movies --limit 20
node-pirate top 7d --category tv --sort date --direction desc
node-pirate top all --category games --sort name --reverse

# Machine-readable output & piping
node-pirate search ubuntu --json
node-pirate search ubuntu --jsonl --magnet
node-pirate search ubuntu --format csv --magnet > results.csv
node-pirate search ubuntu --limit 5 --magnets > magnets.txt
node-pirate search ubuntu --limit 5 --ids
node-pirate search ubuntu --count
printf 'ubuntu linux\n' | node-pirate search --json

# Offline filtering of saved JSON (zero network requests)
node-pirate search ubuntu --limit 0 --json > saved.json
node-pirate filter saved.json --exclude beta --min-seeders 5 --ids
cat saved.json | node-pirate filter --max-size 2GiB --format tsv

# Details, magnet, and IMDb lookups (accepts numeric IDs or TPB page URLs)
node-pirate details 59191690 --magnet
node-pirate details https://thepiratebay.org/description.php?id=59191690 --json
node-pirate magnet 59191690 --no-trackers
node-pirate imdb 59191690
node-pirate download 59191690

# Discovery & configuration
node-pirate endpoints --sort latency
node-pirate categories
node-pirate config
node-pirate config init
```

### Exit statuses

- `0` — success
- `1` — validation error, request error, or all endpoints failed (`ENDPOINT_POOL_FAILURE` in `--json` mode)
- `2` — `--fail-empty` matched 0 results
- `3` — `--strict` encountered partial feed failures while retaining available results (takes precedence over `--fail-empty`)

## Filtering results

`search`, `top`, `filter`, and `tui` share the exact same filter flags:

| Option | Behavior |
| --- | --- |
| `--exclude-category <category>` | Hide category names or IDs separated by commas; parent categories hide children |
| `--include-any <text>` | Require at least one of these title terms (repeatable) |
| `--include <text>` | Require a literal substring in the title (repeatable) |
| `--exclude <text>` | Hide any title containing a literal substring (repeatable) |
| `--min-seeders <number>` | Require at least this many seeders |
| `--min-files <number>`, `--max-files <number>` | Inclusive file-count bounds |
| `--min-size <size>`, `--max-size <size>` | Inclusive byte-size bounds (`B`, `KB/MB/GB/TB`, `KiB/MiB/GiB/TiB`) |
| `--uploader <name>` | Match exact uploader name (case-insensitive) |
| `--exclude-uploader <name>` | Hide exact uploader name (repeatable) |
| `--trusted` | Keep API-reported `trusted` and `vip` statuses |
| `--max-age <duration>` | Keep uploads from the last `12h`, `7d`, or `2w` |
| `--after <YYYY-MM-DD>`, `--before <YYYY-MM-DD>` | Inclusive UTC upload-date bounds |

## Architecture

```text
src/
  main.blood         Program root wiring Blood capabilities & HTTP/TUI layers
  cli.blood          CLI parser, command dispatch, ANSI human tables, exit codes
  tui.blood          Native retained-frame Blood TUI + async worker + Proxy Pool modal
  api.blood          ApiBayClient pool, failover, feed cache, redirect & size guards
  url.blood          Strict RFC 3986 parser, origin checks, credential redaction
  domain.blood       Categories, sorting, formatting, UTC dates & ISO-8601
  filters.blood      Size, age, date, uploader, and title filter engine
  config.blood       Config file + env + CLI precedence and atomic config init
  offline.blood      Saved JSON reader & validator (8 MiB / 5,000 record cap)
  columns.blood      Custom table columns & wide layout renderer
  export.blood       CSV/TSV exporter with formula-injection neutralization
  format.blood       Responsive row/header alignment & details formatting
  completion.blood   Bash/Zsh/Fish scripts + dynamic __complete engine
  json_out.blood     Pretty JSON, JSONL, and structured JSON error emitter
  magnet.blood       Canonical Deluge-compatible magnet URI builder
  imdb.blood         Direct IMDb title & title-search URL builder
  torrent_id.blood   Safe numeric ID & TPB URL identity extractor
  text.blood         ANSI/OSC/BiDi stripping, HTML entity decoding, Unicode widths
  errors.blood       Typed AppError & EndpointPool failure model
  version.blood      Version & User-Agent constants

tests/
  domain_filters_tests.blood
  config_completion_tests.blood
  api_security_tests.blood
  tui_cli_tests.blood
```

## Quality checks

```sh
blood pkg fetch
blood check
blood test
mkdir -p dist
blood build node_pirate.main -o dist/node-pirate --release
```

## License

Dual-licensed under `ISC OR GPL-3.0-only`.
