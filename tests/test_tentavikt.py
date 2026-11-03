"""Tester för bygg/tentavikt.py: nyare tentor väger mer."""
import os, sys, unittest
from datetime import date

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'bygg'))
import tentavikt as T  # noqa: E402

IDAG = date(2026, 11, 3)


class Tentavikt(unittest.TestCase):
    def test_halveras_med_tiden(self):
        self.assertAlmostEqual(T.vikt(IDAG, IDAG), 1.0)
        self.assertAlmostEqual(T.vikt(date(2024, 11, 3), IDAG), 0.5, places=2)
        self.assertLess(T.vikt(date(2020, 3, 16), IDAG), 0.15)

    def test_de_fem_senaste_har_ett_golv(self):
        d = [date(2020, 3, 16), date(2021, 1, 8), date(2022, 1, 12), date(2023, 8, 15), date(2024, 1, 5), date(2025, 3, 17), date(2025, 10, 23)]
        v = T.vikter(d, IDAG)
        nyast = sorted(d, reverse=True)
        self.assertTrue(all(v[x] >= 0.6 for x in nyast[:5]))
        self.assertLess(v[date(2020, 3, 16)], 0.6)
        self.assertGreater(v[date(2025, 10, 23)], v[date(2024, 1, 5)])

    def test_metod_som_aterkommer_pa_nya_tentor_gar_fore(self):
        d = [date(2020, 3, 16), date(2021, 1, 8), date(2022, 1, 12), date(2024, 1, 5), date(2025, 10, 23)]
        v = T.vikter(d, IDAG, senaste=2)
        gammal = T.poang_for_metod([date(2020, 3, 16), date(2021, 1, 8), date(2022, 1, 12)], v)
        ny = T.poang_for_metod([date(2024, 1, 5), date(2025, 10, 23)], v)
        self.assertGreater(ny, gammal, 'två nya tentor väger mer än tre gamla')


if __name__ == '__main__':
    unittest.main()
