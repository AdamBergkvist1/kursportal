"""Hur mycket varje gammal tenta väger när bygget väljer vad som ska in i Tentakärnan.

Alla tentor används, men nyare väger mer (Adam 2026-11-03): vikten halveras för varje
`halveringstid` år, och de fem senaste får aldrig mindre än `golv`. En metod som återkommer
på nya tentor går alltså före en som bara fanns för länge sedan.
"""
from datetime import date


def vikt(tentadatum, idag, halveringstid=2.0):
    """1.0 för en tenta från idag, 0.5 efter `halveringstid` år, och så vidare."""
    ar = max(0.0, (idag - tentadatum).days / 365.25)
    return 0.5 ** (ar / halveringstid)


def vikter(datum, idag, halveringstid=2.0, senaste=5, golv=0.6):
    """{datum: vikt} för alla tentor. De `senaste` nyaste får minst `golv`."""
    ordning = sorted(datum, reverse=True)
    ut = {}
    for i, d in enumerate(ordning):
        v = vikt(d, idag, halveringstid)
        ut[d] = max(v, golv) if i < senaste else v
    return ut


def poang_for_metod(forekomster, v):
    """Summan av vikterna för tentorna där metoden förekommer: Tentakärnans ordning."""
    return sum(v[d] for d in forekomster if d in v)


if __name__ == '__main__':
    idag = date.today()
    for d, x in sorted(vikter([date(2020, 3, 16), date(2023, 8, 15), date(2025, 10, 23)], idag).items()):
        print(d, round(x, 2))
