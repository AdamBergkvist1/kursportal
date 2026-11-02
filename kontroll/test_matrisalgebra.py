import unittest, matrisalgebra as m
class T(unittest.TestCase):
    def ok(self, s, n=1):
        a, f = m.kontrollera(s, 'x'); self.assertEqual(f, []); self.assertEqual(a, n)
    def fel(self, s):
        a, f = m.kontrollera(s, 'x'); self.assertTrue(f, s)
    def test_summa_och_skalar(self):
        self.ok('2[[1, 0], [3, 4]] − [[1, 1], [0, 2]] = [[1, −1], [6, 6]]')
        self.ok('(1/2)[[2, 4], [6, 8]] = [[1, 2], [3, 4]]')
        self.fel('2[[1, 0], [3, 4]] − [[1, 1], [0, 2]] = [[1, −1], [6, 7]]')
    def test_produkt(self):
        self.ok('[[1, 2], [3, 4]][[5], [6]] = [[17], [39]]')
        self.ok('[[1, 2], [3, 4]] [[0, 1], [1, 0]] = [[2, 1], [4, 3]] = [[2, 1], [4, 3]]', 2)
        self.fel('[[1, 2], [3, 4]][[5], [6]] = [[17], [40]]')
        self.fel('[[1, 2, 3]][[1, 2]] = [[1]]')
        self.ok('[[1, 2, 3]][[1, 2]] är ej definierad', 0)
    def test_namn_hoppas_over(self):
        self.ok('$AB$ = [[1, 2], [3, 4]][[5], [6]] = [[17], [39]]')
        self.ok('$A^{-1}$ = [[2, 5], [1, 3]]', 0)
    def test_symbol(self):
        self.ok('[[a, 1], [0, 1]][[1], [1]] = [[a + 1], [1]]')
    def test_radop_ror_inte(self):
        self.ok('[[1, 2 | 1, 0], [3, 4 | 0, 1]]{r2 − 3r1} ∼ [[1, 2 | 1, 0], [0, −2 | −3, 1]]', 0)
    def test_text_med_prefix_och_meningar(self):
        self.ok('Vänsterled: 2[[4, 6], [3, 4]] = [[8, 12], [6, 8]]. Högerled: [[1, 1], [0, 1]][[4, 6], [3, 4]] = [[7, 10], [3, 4]] ✓', 2)
        self.fel('Högerled: [[1, 1], [0, 1]][[4, 6], [3, 4]] = [[7, 10], [3, 5]] ✓')
if __name__ == '__main__':
    unittest.main()
