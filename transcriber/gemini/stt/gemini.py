"""Minimal Gemini client (standard library only). The key comes from GEMINI_API_KEY or the
project's .env (looked for in this folder and up to three folders above it)."""
import base64, json, os, pathlib, time, urllib.request, urllib.error

ROOT = pathlib.Path(__file__).resolve().parent.parent
API = 'https://generativelanguage.googleapis.com/v1beta/models/'


def api_key():
    if os.environ.get('GEMINI_API_KEY'):
        return os.environ['GEMINI_API_KEY'].strip()
    for folder in [ROOT, *ROOT.parents][:4]:          # this folder, or the project's .env above it
        env = folder / '.env'
        if env.is_file():
            for line in env.read_text().splitlines():
                if line.startswith('GEMINI_API_KEY='):
                    return line.split('=', 1)[1].strip().strip('"\'')
    raise RuntimeError('GEMINI_API_KEY missing (put it in the project\'s .env)')


class QuotaError(Exception):
    pass


def generate(model, parts, system=None, schema=None, temperature=0.0, timeout=60, extra=None):
    body = {'contents': [{'role': 'user', 'parts': parts}],
            'generationConfig': {'temperature': temperature, **(extra or {})}}
    if system:
        body['systemInstruction'] = {'parts': [{'text': system}]}
    if schema:
        body['generationConfig'].update(responseMimeType='application/json', responseSchema=schema)
    req = urllib.request.Request(API + model + ':generateContent', data=json.dumps(body).encode(),
                                 headers={'x-goog-api-key': api_key(), 'content-type': 'application/json'})
    t = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            j = json.load(r)
    except urllib.error.HTTPError as e:
        msg = e.read().decode(errors='replace')[:500]
        if e.code == 429:
            raise QuotaError(msg)
        raise RuntimeError(f'Gemini {model} HTTP {e.code}: {msg}')
    text = ''.join(p.get('text', '') for p in (j.get('candidates') or [{}])[0].get('content', {}).get('parts', []))
    return text, time.time() - t, j


def audio_part(wav_bytes, mime='audio/wav'):
    return {'inlineData': {'mimeType': mime, 'data': base64.b64encode(wav_bytes).decode()}}
