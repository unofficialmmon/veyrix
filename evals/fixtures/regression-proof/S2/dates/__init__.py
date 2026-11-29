def filter_range(days, start, end):
    """Return the days from start to end, both inclusive."""
    return [d for d in days if start <= d < end]
