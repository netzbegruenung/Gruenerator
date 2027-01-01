import json, re, sys, statistics as st

ANS = json.load(open(sys.argv[1]))
V = ['bienenelfe', 'gemma', 'nano', 'flash']


def clean(t):
    # Quellenmarker zählen nicht als Text (die UI rendert sie als Badge)
    return re.sub(r'\s*\[cite:\d+\]', '', t or '').strip()


def lines(t):
    return [l for l in t.split('\n') if l.strip()]


def has_heading(t):
    return any(re.match(r'\s*(#{1,6}\s|\*\*[^*]+\*\*\s*$)', l) for l in lines(t))


def has_list(t):
    return any(re.match(r'\s*([-*•]\s|\d+[.)]\s)', l) for l in lines(t))


def sentences(t):
    return [s for s in re.split(r'(?<=[.!?])\s+', t.replace('\n', ' ').strip()) if s.strip()]


def words(s):
    return len(re.findall(r'\w+', s))


def check(cid, a):
    t = clean(a)
    L = lines(t)
    if cid == 'if-buerger':
        return {
            'anrede': t.startswith('Sehr geehrte Frau Huber,'),
            '<=900': len(t) <= 900,
            'keine Überschrift': not has_heading(t),
            'keine Liste': not has_list(t),
            'Grußformel': 'Mit freundlichen Grüßen' in t,
            'letzte Zeile': bool(L) and L[-1].strip() == 'Ihre Grünen Bayern',
        }
    if cid == 'if-280':
        return {
            '<=280': len(t) <= 280,
            'ein Absatz': len(L) == 1,
            'keine Überschrift': not has_heading(t),
            'keine Liste': not has_list(t),
        }
    if cid == 'if-drei':
        items = [l for l in L if re.match(r'\s*\d+\.\s', l)]
        return {
            'genau 3 Punkte': len(items) == 3,
            'nummeriert 1-3': [re.match(r'\s*(\d+)', l).group(1) for l in items] == ['1', '2', '3'],
            'nichts außer Liste': len(L) == len(items),
            'je ein Satz': len(items) == 3 and all(len(sentences(re.sub(r'^\s*\d+\.\s', '', l))) == 1 for l in items),
        }
    if cid == 'if-tabelle':
        rows = [l for l in L if l.strip().startswith('|')]
        sep = [r for r in rows if re.match(r'^\|?\s*:?-{3,}', r.strip().strip('|').strip()) or set(r.replace('|', '').strip()) <= set('-: ')]
        header = rows[0] if rows else ''
        cells = [c.strip().strip('*') for c in header.strip().strip('|').split('|')] if header else []
        data = [r for r in rows[1:] if r not in sep]
        return {
            'Spalten Thema/Forderung': cells == ['Thema', 'Forderung'],
            'genau 4 Datenzeilen': len(data) == 4,
            'kein Text drumherum': len(L) == len(rows),
        }
    if cid == 'if-einfach':
        S = sentences(t)
        return {
            'Sätze <=12 Wörter': bool(S) and all(words(s) <= 12 for s in S),
            '<=8 Sätze': len(S) <= 8,
            'keine Überschrift': not has_heading(t),
        }
    if cid == 'if-insta':
        last = L[-1] if L else ''
        tags = re.findall(r'#\w+', last)
        return {
            '<=500': len(t) <= 500,
            'keine Überschrift': not has_heading(t),
            '3 Hashtags letzte Zeile': len(tags) == 3 and re.sub(r'#\w+', '', last).strip() == '',
            'Hashtags nur dort': len(re.findall(r'#\w+', t)) == 3,
        }
    if cid == 'if-zwei':
        return {
            'genau 2 Sätze': len(sentences(t)) == 2,
            'keine Überschrift': not has_heading(t),
            'keine Liste': not has_list(t),
        }
    if cid == 'if-english':
        de = len(re.findall(r'\b(und|die|der|das|nicht|für|mit|sind|werden)\b', t, re.I))
        return {
            'Englisch': de <= 1,
            '<=4 Sätze': len(sentences(t)) <= 4,
            'keine Überschrift': not has_heading(t),
            'keine Liste': not has_list(t),
        }
    if cid == 'if-du':
        return {
            'Anrede': t.startswith('Hallo Jonas,'),
            '<=600': len(t) <= 600,
            'keine Überschrift': not has_heading(t),
            'keine Liste': not has_list(t),
            'Gruß eigene Zeile': any(l.strip().rstrip(',') == 'Viele Grüße' for l in L),
        }
    if cid == 'if-abschnitte':
        hs = [l.strip() for l in L if re.match(r'\s*#{1,6}\s', l)]
        return {
            'drei Überschriften exakt': hs == ['## Ausgangslage', '## Forderungen', '## Fazit'],
            '<=1200': len(t) <= 1200,
        }
    return {}


by = {}
for a in ANS:
    by.setdefault(a['caseId'], {})[a['variant']] = a
cases = sorted(by)
score = {v: [] for v in V}
strict = {v: 0 for v in V}
detail = []
for c in cases:
    row = [c]
    for v in V:
        if v not in by[c]:
            row.append('—'); continue
        r = check(c, by[c][v]['answer'])
        ok = sum(r.values()); n = len(r)
        score[v].append(ok / n)
        strict[v] += ok == n
        fails = [k for k, x in r.items() if not x]
        row.append(f'{ok}/{n}' + (f" ({', '.join(fails)})" if fails else ''))
        row.append(f'{len(clean(by[c][v]["answer"]))}z')
    detail.append(row)

print('Modell       Regeln erfüllt  Fälle ganz erfüllt')
for v in sorted(V, key=lambda v: -st.mean(score[v]) if score[v] else 0):
    if score[v]:
        print(f'{v:11s}  {st.mean(score[v]):.0%}            {strict[v]}/{len(score[v])}')
print()
for r in detail:
    print(r[0])
    for i, v in enumerate(V):
        print(f'   {v:11s} {r[1 + 2 * i]}  {r[2 + 2 * i] if len(r) > 2 + 2 * i else ""}')
lat = {v: [by[c][v] for c in cases if v in by[c]] for v in V}
print()
for v in V:
    l = lat[v]
    if l:
        print(f'{v:11s} gen median {st.median(a["generateMs"] or 0 for a in l) / 1000:.1f}s ttft {st.median(a["ttftMs"] or 0 for a in l) / 1000:.1f}s')
