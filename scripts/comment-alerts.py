#!/usr/bin/env python3
"""VPS cron worker. Reads production comments without changing the website DB."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path.home() / '.config/telegram-notifications/comment-alerts'
SENDER = Path.home() / '.local/lib/writing-workflow/scripts/whatsapp-topics.py'
MODERATION_URL = 'https://adityakinjawadekar.com/admin/comments'
QUERY = """
import json, sqlite3, sys
db = sqlite3.connect('file:/opt/portfolio/data/portfolio.db?mode=ro', uri=True, timeout=5)
db.row_factory = sqlite3.Row
since = int(sys.argv[1])
if since < 0:
    print(json.dumps(db.execute('SELECT coalesce(max(id),0) FROM comments').fetchone()[0]))
else:
    print(json.dumps([dict(r) for r in db.execute('''
      SELECT c.id,c.name,c.body,c.is_private,c.status,p.title,p.slug,p.published
      FROM comments c JOIN posts p ON p.id=c.post_id
      WHERE c.id>? AND c.is_admin=0 ORDER BY c.id LIMIT 20''', (since,))]))
db.close()
"""


def comments(since):
    result = subprocess.run(
        ['/usr/bin/sudo', '-n', '-u', 'portfolio', '/usr/bin/python3', '-c', QUERY, str(since)],
        capture_output=True, timeout=15, check=True)
    return json.loads(result.stdout)


def save(state):
    fd, name = tempfile.mkstemp(dir=ROOT, prefix='.state-')
    try:
        with os.fdopen(fd, 'w') as out:
            json.dump(state, out)
            out.flush()
            os.fsync(out.fileno())
        os.replace(name, ROOT / 'state.json')
        directory = os.open(ROOT, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def caption(comment):
    if comment['is_private'] or comment['status'] != 'approved' or not comment['published']:
        return f"Comment #{comment['id']} needs review\nManage: {MODERATION_URL}"
    return (f"New comment #{comment['id']} on {comment['title'][:300]}\n"
            f"From: {comment['name'][:100]}\n\n{comment['body'][:1500]}\n\n"
            f"https://adityakinjawadekar.com/writing/{comment['slug'][:300]}\n"
            f"Manage: {MODERATION_URL}")


def deliver(state):
    pending = state['pending']
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=ROOT) as message:
        message.write(pending['text'])
        message.flush()
        result = subprocess.run(
            ['/usr/bin/python3', str(SENDER), 'send',
             '--id', f"portfolio-comment-{pending['id']}", '--text-file', message.name],
            capture_output=True, timeout=30, check=True)
    receipt = json.loads(result.stdout)
    if receipt.get('status') != 'sent' or not receipt.get('message_id'):
        raise RuntimeError('WhatsApp delivery request was not accepted')
    state.update(last_id=pending['id'], pending=None)
    state.pop('failures', None)
    save(state)
    print(f"Comment alert {pending['id']} accepted by WhatsApp", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--initialize', action='store_true', help='Baseline existing comments; never sends')
    args = parser.parse_args()
    os.umask(0o077)
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (ROOT / 'lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        path = ROOT / 'state.json'
        if args.initialize:
            if path.exists():
                raise RuntimeError('Already initialized; refusing to reset delivery state')
            save({'last_id': comments(-1), 'pending': None})
            print('Comment alert baseline saved; no messages sent')
            return
        state = json.loads(path.read_text())
        if state['pending'] is not None:
            if not isinstance(state['pending'], dict):
                raise RuntimeError('Uncertain Telegram delivery requires reconciliation')
            deliver(state)
        for comment in comments(state['last_id']):
            # Retry the same caption and ID after an ambiguous submission.
            state['pending'] = {'id': comment['id'], 'text': caption(comment)}
            save(state)
            deliver(state)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('Comment alerts failed or paused; inspect private state and configuration.', file=sys.stderr)
        sys.exit(1)
