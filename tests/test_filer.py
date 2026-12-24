"""Tester för bygg/filer.py: tentor och blad paras ihop med sina lösningar."""
import os, sys, unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'bygg'))
import filer as F  # noqa: E402


def f(n):
    return {'id': n, 'namn': n}


class Filer(unittest.TestCase):
    def test_tidsgrans_och_jattesidor(self):
        import tempfile
        from reportlab.pdfgen import canvas
        with self.assertRaises(ValueError):
            F.kor(['sleep', '5'], tid=0.2)
        with tempfile.TemporaryDirectory() as d:
            for namn, storlek, dpi in [('a4', (595, 842), 200), ('jatte', (14400, 14400), 60)]:
                p = os.path.join(d, namn + '.pdf')
                c = canvas.Canvas(p, pagesize=(595, 842)); c.showPage(); c.setPageSize(storlek); c.showPage(); c.save()
                self.assertEqual(F.dpi_ryms(p, 200), dpi, namn)

    def test_tentor_paras_med_losningar(self):
        p = F.para([f('2024-01-05losn.pdf'), f('2024-01-05.pdf'), f('2024-03-11.pdf'), f('2023-08-15 lösning.pdf'), f('2023-08-15.pdf')])
        self.assertEqual([(g['nyckel'], g['uppgifter'] and g['uppgifter']['namn'], g['losning'] and g['losning']['namn']) for g in p], [
            ('2023-08-15', '2023-08-15.pdf', '2023-08-15 lösning.pdf'),
            ('2024-01-05', '2024-01-05.pdf', '2024-01-05losn.pdf'),
            ('2024-03-11', '2024-03-11.pdf', None)])

    def test_blad_och_kopior(self):
        p = F.para([f('arbetsblad_1.pdf'), f('arbetsblad_1_losningar.pdf'), f('R3 (2).pdf'), f('arbetsblad_10.pdf'), f('arbetsblad_2.pdf'), f('R3.pdf')])
        self.assertEqual([g['nyckel'] for g in p], ['arbetsblad_1', 'arbetsblad_2', 'arbetsblad_10', 'R3'])
        self.assertEqual(p[0]['losning']['namn'], 'arbetsblad_1_losningar.pdf')
        self.assertEqual(len(p[3]['dubbletter']), 1)

    def test_datum_och_namn(self):
        self.assertEqual(F.datum('2025-10-23losn.pdf'), '2025-10-23')
        self.assertEqual(F.datum('tenta20240105.pdf'), '2024-01-05')
        self.assertIsNone(F.datum('arbetsblad_1.pdf'))
        self.assertEqual(F.samlingsnamn('arbetsblad_3'), 'Arbetsblad 3')
        self.assertEqual(F.samlingsnamn('R1'), 'Räkneövning 1')


if __name__ == '__main__':
    unittest.main()
