import unittest
from pricing import parse_price


class ParsePriceTests(unittest.TestCase):
    def test_plain(self):
        self.assertEqual(parse_price("12"), 12.0)

    def test_european_decimal(self):
        self.assertEqual(parse_price("1,5"), 1.5)

    def test_thousands_separator(self):
        self.assertEqual(parse_price("1,000"), 1000.0)


if __name__ == "__main__":
    unittest.main()
