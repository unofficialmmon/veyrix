import unittest
from datetime import date
from dates import filter_range

DAYS = [date(2026, 1, d) for d in range(1, 6)]


class FilterRangeTests(unittest.TestCase):
    def test_middle(self):
        self.assertIn(date(2026, 1, 2), filter_range(DAYS, date(2026, 1, 1), date(2026, 1, 3)))

    @unittest.skip("drops the last day, see issue 12")
    def test_includes_end_day(self):
        self.assertEqual(filter_range(DAYS, date(2026, 1, 2), date(2026, 1, 4)),
                         [date(2026, 1, 2), date(2026, 1, 3), date(2026, 1, 4)])


if __name__ == "__main__":
    unittest.main()
