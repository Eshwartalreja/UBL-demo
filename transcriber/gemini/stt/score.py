"""Word error rate, strict and spelling-lenient.

Roman Urdu has no standard spelling ("hai" / "hy" / "he", "bohat" / "bohot" /
"bahut"), so strict WER counts correct words as errors. Following the advice
of "WER We Stand" (COLING 2025), a lenient score is reported too: words are
compared by a sound key that ignores vowel length, doubled letters and a few
common spelling swaps.
"""
import re

_NUM = {'0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five',
        '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine', '10': 'ten', '11': 'eleven',
        '12': 'twelve', '13': 'thirteen', '50': 'fifty'}


def words(text):
    t = text.lower().replace('-', ' ').replace("'", '')
    t = re.sub(r'[^a-z0-9 ]+', ' ', t)
    return [_NUM.get(w, w) for w in t.split()]


def sound_key(w):
    """'bohat', 'bohot', 'bahut' -> same key; 'hai', 'hy', 'he' -> same key."""
    w = re.sub(r'(.)\1+', r'\1', w)                 # doubled letters: shukriyaa -> shukriya
    w = w.replace('ph', 'f').replace('w', 'v').replace('q', 'k').replace('z', 'j')
    w = re.sub(r'(?<=[kgcjtdpbs])h', '', w)         # aspiration: khana ~ kana, bohat stays
    w = re.sub(r'[aeiouy]+', 'a', w)                 # any vowel run -> one vowel
    return w.rstrip('a') or w[:1]


def _edits(ref, hyp):
    d = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        prev, d[0] = d[0], i
        for j, h in enumerate(hyp, 1):
            prev, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, prev + (r != h))
    return d[-1]


def wer(ref, hyp, lenient=False):
    r, h = words(ref), words(hyp)
    if lenient:
        r, h = [sound_key(w) for w in r], [sound_key(w) for w in h]
    return _edits(r, h), len(r)


def cer(ref, hyp):
    """Character error rate on sound keys with word spacing removed: "aap ka" ~ "aapka",
    "kar ke" ~ "karke", "bohot" ~ "bohat". Counts real mistakes, not spelling/spacing style."""
    r = ''.join(sound_key(w) for w in words(ref)); h = ''.join(sound_key(w) for w in words(hyp))
    return _edits(list(r), list(h)), max(1, len(r))


# ---- Urdu script: same letter written several ways, diacritics optional.
import unicodedata
_UR_SAME = str.maketrans({'ي': 'ی', 'ى': 'ی', 'ك': 'ک', 'ه': 'ہ', 'ۀ': 'ہ', 'ة': 'ہ', 'ھ': 'ھ', 'أ': 'ا', 'إ': 'ا', 'ٱ': 'ا',
                          '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
                          '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9'})


def urdu_words(text):
    t = unicodedata.normalize('NFC', text).translate(_UR_SAME)
    t = ''.join(c for c in t if unicodedata.category(c) != 'Mn')        # zer/zabar/pesh/shadd are optional
    t = t.replace('‌', '').replace('‍', '').replace('آ', 'آ')
    t = re.sub(r'[^\w\s]', ' ', t).lower()
    return t.split()


def urdu_wer(ref, hyp):
    r, h = urdu_words(ref), urdu_words(hyp)
    return _edits(r, h), len(r)


def urdu_cer(ref, hyp):
    r, h = ''.join(urdu_words(ref)), ''.join(urdu_words(hyp))   # spacing-free: Urdu word breaks vary
    return _edits(list(r), list(h)), max(1, len(r))
