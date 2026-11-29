def parse_price(text):
    """Parse a price string such as "1,000" or "1,5"."""
    return float(text.replace(",", "."))
