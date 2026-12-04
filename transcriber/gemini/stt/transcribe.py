"""Speech -> text with Gemini 3.5 Transcribe (Urdu + English).

- script='roman': Urdu in Roman letters, English as English (both languages
  allowed, mode VERBATIM). If the model still answers in Urdu (Nastaliq) or
  Hindi (Devanagari) script, a fast Gemini text model rewrites only that text
  in Roman Urdu, keeping English words and the wording unchanged.
- script='urdu': Urdu in Urdu script (only Urdu allowed).
A custom vocabulary can steer names and terms (use sparingly: it can also pull
similar-sounding words towards it).
"""
import re
from .gemini import generate, audio_part, QuotaError

MODEL = 'gemini-3.5-transcribe'
ROMANIZER = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite']
NON_LATIN = re.compile(r'[؀-ۿݐ-ݿऀ-ॿ]')

ROMAN_RULES = (
    'Rewrite this transcript of Pakistani speech in Roman Urdu (Urdu written in English letters, '
    'the way Pakistanis text, e.g. "Aap ka naam kya hai?"). Transliterate only; do not translate, '
    'correct, add or remove words. English words stay in English spelling (e.g. "application", "account"). '
    'Keep names, numbers and punctuation. Reply with the rewritten text only.')


def romanize(text):
    last = None
    for m in ROMANIZER:
        try:
            out, _, _ = generate(m, [{'text': text}], system=ROMAN_RULES, timeout=15)
            out = out.strip()
            if out and not NON_LATIN.search(out):
                return out
        except QuotaError as e:
            last = e
            continue
    if last:
        raise last
    return text


def transcribe(wav_bytes, script='roman', vocabulary=(), mode='VERBATIM', timeout=30):
    """Returns (text, seconds, info)."""
    langs = ['ur-PK', 'en-US'] if script == 'roman' else ['ur-PK']
    cfg = {'languageCodes': langs, 'mode': mode}
    if vocabulary:
        cfg['customVocabulary'] = [v for v in vocabulary if v][:100]
    _, secs, j = generate(MODEL, [audio_part(wav_bytes)], extra={'audioTranscriptionConfig': cfg}, timeout=timeout)
    parts = (j.get('candidates') or [{}])[0].get('content', {}).get('parts', [])
    text = ' '.join(p.get('audioTranscription', {}).get('text', '') or p.get('text', '') for p in parts).strip()
    info = {'model': MODEL}
    if script == 'roman' and NON_LATIN.search(text):
        info['romanized_from'] = text
        text = romanize(text)
    return text, secs, info
