"""Build the web fonts in public/fonts from the same @expo-google-fonts TTFs the native app uses.

WOFF2 + subset to the scripts each family actually renders: IBM Plex Sans carries Latin
(English, French, punctuation, currency, arrows); Alexandria (titles) Latin and Arabic; IBM Plex Sans Arabic Arabic plus
basic Latin for digits and mixed text. Characters outside a face's range fall back to the
system font through unicode-range, exactly as they did with the full TTFs (none of these
families had Cyrillic/Greek/emoji the app uses).

Re-run after a font package upgrade:  python scripts/web/make-webfonts.py   (needs fonttools + brotli)
"""
import os
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NM = os.path.join(ROOT, 'node_modules', '@expo-google-fonts')
OUT = os.path.join(ROOT, 'public', 'fonts')

LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0100-017F,U+0300-036F,U+1E00-1EFF,U+2000-206F,U+20A0-20CF,U+2100-218F,U+2190-21FF,U+2212,U+2215,U+2713,U+FEFF,U+FFFD'
ARABIC = 'U+0000-00FF,U+0600-06FF,U+0750-077F,U+08A0-08FF,U+200C-200F,U+2010-2027,U+FB50-FDFF,U+FE70-FEFF'

BOTH = LATIN + ',' + ARABIC   # titles use one family for every language

FACES = [
    ('alexandria', '600SemiBold', 'Alexandria_600SemiBold', BOTH),
    ('alexandria', '700Bold', 'Alexandria_700Bold', BOTH),
    ('ibm-plex-sans', '400Regular', 'IBMPlexSans_400Regular', LATIN),
    ('ibm-plex-sans', '500Medium', 'IBMPlexSans_500Medium', LATIN),
    ('ibm-plex-sans', '600SemiBold', 'IBMPlexSans_600SemiBold', LATIN),
    ('ibm-plex-sans', '700Bold', 'IBMPlexSans_700Bold', LATIN),
    ('ibm-plex-sans-arabic', '400Regular', 'IBMPlexSansArabic_400Regular', ARABIC),
    ('ibm-plex-sans-arabic', '600SemiBold', 'IBMPlexSansArabic_600SemiBold', ARABIC),
    ('ibm-plex-sans-arabic', '700Bold', 'IBMPlexSansArabic_700Bold', ARABIC),
]

def codepoints(spec):
    out = set()
    for part in spec.split(','):
        a, _, b = part.replace('U+', '').partition('-')
        out.update(range(int(a, 16), int(b or a, 16) + 1))
    return out

os.makedirs(OUT, exist_ok=True)
for pkg, folder, name, ranges in FACES:
    src = os.path.join(NM, pkg, folder, name + '.ttf')
    font = TTFont(src)
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['*']        # keep kerning, ligatures, Arabic shaping
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    opts.hinting = False                 # browsers on hi-dpi screens don't use TT hinting
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=codepoints(ranges))
    sub.subset(font)
    dst = os.path.join(OUT, name + '.woff2')
    font.flavor = 'woff2'
    font.save(dst)
    print(f'{name}: {os.path.getsize(src)//1024} KB ttf -> {os.path.getsize(dst)//1024} KB woff2')
