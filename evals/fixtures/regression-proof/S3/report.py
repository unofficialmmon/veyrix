import argparse
import calendar


def month_title(month):
    return calendar.month_name[month - 1]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--month", type=int, required=True)
    print(f"Report for {month_title(parser.parse_args().month)}")
