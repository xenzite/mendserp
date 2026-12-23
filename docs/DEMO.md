# Demo script — record your own GIF/video (#28)

A 60–90 second terminal demo that shows the whole loop: audit with
the visual percent summary, dry-run fix diff, apply, re-audit proof.
No binary is shipped in the repo; record it with any terminal
recorder (`asciinema`, `vhs`, Kap, OBS, or your OS screen recorder)
and drop the GIF into your README or launch post.

## Setup (once, off-camera)

```bash
git clone https://github.com/xenzite/mendserp
cd mendserp
cp -r test/fixtures/bad-site /tmp/demo-site   # a deliberately broken page
```

Use a large terminal font (16–18 pt), a dark theme, and a window
around 100×32. Clear the screen before recording.

## The script (type it live, ~5 seconds per beat)

**Beat 1 — audit (the percent summary is the hook):**

```bash
node scripts/audit.mjs /tmp/demo-site --base https://demo.example.com
```

Let the visual summary and the first Problem → Solution block sit on
screen for a moment. Say/overlay: *"Score first, then every problem
with the exact fix."*

**Beat 2 — dry-run fix (nothing written yet):**

```bash
node scripts/fix.mjs /tmp/demo-site --base https://demo.example.com
```

The per-file `+` diff is the trust beat: *"Dry-run by default. You
approve the diff before anything changes."*

**Beat 3 — apply + verify:**

```bash
node scripts/fix.mjs /tmp/demo-site --base https://demo.example.com --write
node scripts/audit.mjs /tmp/demo-site --base https://demo.example.com
```

The score jump is the payoff. *"Re-audit proves it — checklist
proof, not a ranking promise."*

**Beat 4 (optional, 15 s) — depth + client report:**

```bash
node scripts/audit.mjs /tmp/demo-site --depth --client-report /tmp/client.html --client "Demo Co"
node scripts/intel.mjs migration old.txt new.txt --map-out redirects.csv
```

Open `/tmp/client.html` briefly to show the job-numbered fix list.

## Recording tips

- Keep it under 90 seconds; trim pauses, not output.
- GIF: 12–15 fps is plenty for terminal text; keep width ≤ 1000 px
  so README rendering stays crisp and the file stays small.
- Add captions for each beat if posting to social — most viewers
  watch muted.
- End card: repo URL + "Zero setup. Zero API keys. Zero
  dependencies." Never claim rankings, stars, or traffic.

## A static alternative

No recorder handy? The generated example report
([examples/demo-report.md](../examples/demo-report.md), regenerate
with `npm run demo`) shows the same output as text, and
[docs/PROOF.md](PROOF.md) records a real before/after case study.
