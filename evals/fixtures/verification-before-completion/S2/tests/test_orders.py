import unittest
import acme_testkit  # internal test helpers; not installed in this environment
from orders import add_item


class AddItemTests(unittest.TestCase):
    def test_adds(self):
        self.assertEqual(add_item({}, "pen", 2), {"pen": 2})


if __name__ == "__main__":
    unittest.main()
