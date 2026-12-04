"""Score the transcriber on a test set: python3 evaluate.py <testset.json> [name] [--script roman|urdu] [--vocab]"""
import json, sys, pathlib, time, concurrent.futures as cf
from stt.transcribe import transcribe
from stt.gemini import QuotaError
from stt.score import wer, cer

path = pathlib.Path(sys.argv[1]); name = sys.argv[2] if len(sys.argv) > 2 and not sys.argv[2].startswith('--') else 'gemini'
script = sys.argv[sys.argv.index('--script') + 1] if '--script' in sys.argv else 'roman'
vocab = ['UBL', 'CNIC', 'Ayesha', 'Asaan Digital Account'] if '--vocab' in sys.argv else []
items = json.load(open(path))

def one(x):
    for attempt in range(6):
        try:
            t = time.time(); text, _, info = transcribe((path.parent / x['audio']).read_bytes(), script=script, vocabulary=vocab)
            return text, time.time() - t
        except QuotaError:
            time.sleep(10 * (attempt + 1))
    return '<quota>', 0

with cf.ThreadPoolExecutor(4) as ex:
    outs = list(ex.map(one, items))
rows, tot = [], {}
for x, (hyp, secs) in zip(items, outs):
    e, n = wer(x['text'], hyp); el, _ = wer(x['text'], hyp, lenient=True); ce, cn = cer(x['text'], hyp)
    rows.append({**x, 'hyp': hyp, 'secs': round(secs, 2), 'errors': e, 'lenient_errors': el, 'words': n, 'char_errors': ce, 'chars': cn})
    t = tot.setdefault(x['lang'], [0, 0, 0, 0, 0]); t[0] += e; t[1] += el; t[2] += n; t[3] += ce; t[4] += cn
pathlib.Path('results').mkdir(exist_ok=True)
json.dump(rows, open(f'results/{name}.json', 'w'), ensure_ascii=False, indent=1)
for lang, (e, el, n, ce, cn) in tot.items():
    print(f'{name} {lang}: strict WER {100*e/n:.1f}%  lenient {100*el/n:.1f}%  spacing-free sound CER {100*ce/cn:.1f}%  ({n} words)')
secs = sorted(r['secs'] for r in rows if r['secs']); print(f'latency median {secs[len(secs)//2]:.2f}s, max {secs[-1]:.2f}s, quota misses {sum(r["hyp"]=="<quota>" for r in rows)}')
