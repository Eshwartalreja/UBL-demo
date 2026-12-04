"""Same 20 real-speaker Urdu clips: Gemini Transcribe vs general Gemini models with a transcription prompt."""
import json, sys, time, pathlib, concurrent.futures as cf
from stt.score import urdu_wer, urdu_cer
from stt.gemini import generate, audio_part, QuotaError
from stt.transcribe import transcribe
path = pathlib.Path('testsets/fleurs_ur_pk/testset.json'); items = json.load(open(path))[:20]
PROMPT = ('Transcribe this audio exactly as spoken, word for word, in Urdu script. Do not translate, '
          'summarise, correct grammar or add anything. Reply with the transcript only.')
def run(model, x):
    wav = (path.parent / x['audio']).read_bytes()
    for a in range(4):
        try:
            t = time.time()
            if model == 'gemini-3.5-transcribe': text, _, _ = transcribe(wav, script='urdu')
            else: text, _, _ = generate(model, [audio_part(wav), {'text': PROMPT}], timeout=90)
            return text.strip(), time.time() - t
        except QuotaError as e:
            if a == 3: return '<quota>', 0
            time.sleep(15 * (a + 1))
        except Exception as e:
            return '<error ' + str(e)[:80] + '>', 0
for model in sys.argv[1:]:
    with cf.ThreadPoolExecutor(3) as ex: outs = list(ex.map(lambda x: run(model, x), items))
    ok = [(x, o) for x, o in zip(items, outs) if not o[0].startswith('<')]
    E = sum(urdu_wer(x['text'], o[0])[0] for x, o in ok); N = sum(urdu_wer(x['text'], o[0])[1] for x, o in ok)
    CE = sum(urdu_cer(x['text'], o[0])[0] for x, o in ok); CN = sum(urdu_cer(x['text'], o[0])[1] for x, o in ok)
    secs = sorted(o[1] for _, o in ok)
    print(f'{model:24} WER {100*E/max(N,1):5.1f}%  CER {100*CE/max(CN,1):4.1f}%  median {secs[len(secs)//2] if secs else 0:.1f}s  failed {len(items)-len(ok)}' + (f'  e.g. {outs[0][0][:60]}' if len(ok) < len(items) else ''))
