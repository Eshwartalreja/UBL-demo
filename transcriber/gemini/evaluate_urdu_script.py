"""Real-speaker Urdu (FLEURS, Urdu-script references): Gemini Transcribe vs local Whisper.
python3 evaluate_urdu_script.py testsets/fleurs_ur_pk/testset.json gemini|whisper"""
import json, sys, time, pathlib, concurrent.futures as cf
from stt.score import urdu_wer, urdu_cer
path = pathlib.Path(sys.argv[1]); engine = sys.argv[2]
items = json.load(open(path))
if engine == 'gemini':
    from stt.transcribe import transcribe
    from stt.gemini import QuotaError
    def one(x):
        for a in range(6):
            try:
                t = time.time(); text, _, _ = transcribe((path.parent / x['audio']).read_bytes(), script='urdu'); return text, time.time() - t
            except QuotaError: time.sleep(10 * (a + 1))
        return '<quota>', 0
    with cf.ThreadPoolExecutor(4) as ex: outs = list(ex.map(one, items))
else:
    import mlx_whisper
    M = str(pathlib.Path(__file__).resolve().parent.parent / 'whisper/models/whisper-large-v3-turbo')
    outs = []
    for x in items:
        import numpy as np, scipy.io.wavfile as wf
        sr, a = wf.read(str(path.parent / x['audio'])); assert sr == 16000
        a = a.astype(np.float32) / (32768 if a.dtype == np.int16 else 1)
        if a.ndim > 1: a = a.mean(1)
        t = time.time(); r = mlx_whisper.transcribe(a, path_or_hf_repo=M, language='ur', temperature=0.0)
        outs.append((r['text'].strip(), time.time() - t))
E = N = CE = CN = 0; rows = []
for x, (hyp, s) in zip(items, outs):
    e, n = urdu_wer(x['text'], hyp); ce, cn = urdu_cer(x['text'], hyp); E += e; N += n; CE += ce; CN += cn
    rows.append({**x, 'hyp': hyp, 'secs': round(s, 2), 'errors': e, 'words': n, 'char_errors': ce})
json.dump(rows, open(f'results/fleurs_ur_{engine}.json', 'w'), ensure_ascii=False, indent=1)
secs = sorted(r['secs'] for r in rows)
print(f'{engine}: WER {100*E/N:.1f}%  CER {100*CE/CN:.1f}%  ({N} words, {len(rows)} clips)  median {secs[len(secs)//2]:.1f}s')
