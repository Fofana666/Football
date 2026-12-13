import unittest
from datetime import datetime, timedelta, timezone
from scripts.odds_comparison import collect, render


class OddsComparisonTest(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 13, 20, tzinfo=timezone.utc)
        self.book = {'key': 'onexbet', 'last_update': self.now.isoformat(), 'markets': [
            {'key': 'h2h', 'outcomes': [{'name': 'A<script>', 'price': 2},
                                        {'name': 'Draw', 'price': 3}, {'name': 'B', 'price': 4}]}]}
        self.event = {'home_team': 'A<script>', 'away_team': 'B',
                      'commence_time': (self.now + timedelta(hours=2)).isoformat(),
                      'bookmakers': [self.book]}

    def test_complete_current_and_escaped(self):
        rows = collect([self.event], 'Liga', self.now)
        self.assertEqual(len(rows), 1)
        page = render(rows, self.now, 0)
        self.assertIn('A&lt;script&gt;', page)
        self.assertIn('data-price="2"', page)
        self.assertIn('au moins deux prix récents', page)
        self.assertIn('Filtrer par équipe ou compétition', page)

    def test_stale_started_or_incomplete_excluded(self):
        self.assertEqual(collect([self.event], 'Liga', self.now + timedelta(hours=3)), [])
        self.book['last_update'] = (self.now - timedelta(hours=15)).isoformat()
        self.assertEqual(collect([self.event], 'Liga', self.now), [])
        self.book['last_update'] = self.now.isoformat()
        self.book['markets'][0]['outcomes'].pop()
        self.assertEqual(collect([self.event], 'Liga', self.now), [])

    def test_absent_key_is_explicit(self):
        self.assertIn('Clé indisponible', render([], self.now, 0, missing=True))


if __name__ == '__main__':
    unittest.main()
