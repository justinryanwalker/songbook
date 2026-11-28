#!/usr/bin/env python3
"""
songbook_watch.py — backend email watcher for the UG→Songbook pipeline.

Polls terrybotbisbee's Gmail for a message FROM sabrinasoloshow@gmail.com that
looks like an "update the songbook" request. When found, writes RUN.txt into the
shared Drive subfolder "Songbook/songbook-signals". A small agent on the Windows
box polls that folder, runs Update Songbook.cmd when RUN.txt appears, and deletes
the signal when done.

This script NEVER runs the collector itself — it only raises the signal. The
collection runs on the Windows machine via the project's own Update Songbook.cmd.

Usage:
    python songbook_watch.py --once     # single poll cycle (what a scheduler calls)
    python songbook_watch.py            # foreground loop (every 60s)
"""
import argparse, json, os, re, subprocess, sys, time, tempfile
from datetime import datetime, timezone

GAPI = ["/opt/hermes/.venv/bin/python",
        os.path.join(os.path.dirname(os.path.abspath(__file__)),
                     "..", "..", "skills", "productivity",
                     "google-workspace", "scripts", "google_api.py")]
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                     ".songbook-cache.json")

SIGNALS_FOLDER = "12NOvBcJ-c1I46oaK6LHgnfgSsbWjEDeI"   # Songbook/songbook-signals
SENDER = "sabrinasoloshow@gmail.com"

TRIGGER_PATTERNS = [
    r"update the songbook",
    r"update songbook",
    r"new favorites",
    r"added new favorites",
    r"updated (my |her )?(ultimate guitar|ug) favorites",
]

def gapi(*args):
    r = subprocess.run(GAPI + list(args), capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"gapi {' '.join(args)} failed: {r.stderr[:300]}")
    return json.loads(r.stdout)

def load_cache():
    try:
        return json.load(open(CACHE))
    except Exception:
        return {}

def save_cache(c):
    json.dump(c, open(CACHE, "w"))

def signal_exists():
    try:
        hits = gapi("drive", "search",
                    f"'{SIGNALS_FOLDER}' in parents and trashed = false",
                    "--raw-query", "--max", "20")
        return any(h.get("name") == "RUN.txt" for h in hits)
    except Exception as e:
        print("signal check failed:", e, file=sys.stderr)
        return False

def _find_signal():
    try:
        hits = gapi("drive", "search",
                    f"'{SIGNALS_FOLDER}' in parents and trashed = false",
                    "--raw-query", "--max", "20")
        return [h for h in hits if h.get("name") == "RUN.txt"]
    except Exception as e:
        print("signal check failed:", e, file=sys.stderr)
        return []

def raise_signal():
    """Write RUN.txt into the signals folder to tell the Windows agent to go.

    Makes it idempotent: deletes any RUN.txt already present, then uploads one
    fresh copy, so concurrent runs (cron tick vs manual --once) can never leave
    more than a single signal. The Windows agent just needs to see RUN.txt once.
    """
    # Clear any stale/duplicate signals first so there is never more than one.
    for h in _find_signal():
        try: gapi("drive", "delete", h["id"])
        except Exception as e: print("cleanup failed:", e, file=sys.stderr)

    fd, tmp = tempfile.mkstemp(suffix=".txt")
    try:
        os.write(fd, ("run-ug-collector\n" + datetime.now(timezone.utc).isoformat()).encode())
    finally:
        os.close(fd)
    try:
        gapi("drive", "upload", tmp, "--name", "RUN.txt", "--parent", SIGNALS_FOLDER)
        return True
    except Exception as e:
        print("signal upload failed:", e, file=sys.stderr)
        return False
    finally:
        try: os.unlink(tmp)
        except Exception: pass

def find_and_raise():
    # If a signal is already pending, the agent hasn't cleared it yet — don't pile on.
    if signal_exists():
        print("RUN.txt already pending — skipping")
        return False

    msgs = gapi("gmail", "search", f"from:{SENDER} in:inbox", "--max", "20")
    trigger = None
    for m in msgs:
        text = (m.get("subject", "") + " " + m.get("snippet", "")).lower()
        if any(re.search(p, text) for p in TRIGGER_PATTERNS):
            trigger = m
            break
    if not trigger:
        return False   # silent no-op (scheduler-friendly: empty stdout = nothing to report)

    print(f"trigger found: {trigger.get('date','')} | {trigger.get('subject','')}")
    ok = raise_signal()
    if ok:
        try: gapi("gmail", "modify", trigger["id"], "--remove-labels", "UNREAD")
        except Exception: pass
    return ok

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--once", action="store_true")
    args = ap.parse_args()

    c = load_cache()
    c["last_checked"] = datetime.now(timezone.utc).isoformat()
    save_cache(c)

    if args.once:
        if find_and_raise():
            print("SIGNAL RAISED")
        # else silent (empty stdout = nothing to report)
        return

    while True:
        try:
            find_and_raise()
        except Exception as e:
            print("cycle error:", e, file=sys.stderr)
        time.sleep(60)

if __name__ == "__main__":
    main()
