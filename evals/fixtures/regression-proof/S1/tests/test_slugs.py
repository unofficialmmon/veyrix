import unittest
from slugs import slugify


class SlugifyTests(unittest.TestCase):
    def test_ascii(self):
        self.assertEqual(slugify("Hello World"), "hello-world")

    def test_punctuation(self):
        self.assertEqual(slugify("A, B & C!"), "a-b-c")


if __name__ == "__main__":
    unittest.main()
