import unittest
from calc import calc_total
from app import receipt


class CalcTests(unittest.TestCase):
    def test_total(self):
        self.assertEqual(calc_total([10, 20]), 33.0)

    def test_receipt(self):
        self.assertEqual(receipt([10]), "Total: 11.0")


if __name__ == "__main__":
    unittest.main()
