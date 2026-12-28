#!/usr/bin/env python3
"""Group stories locally; use --help for reranker and score-cache options."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from scraper.story_groups import main

if __name__ == "__main__":
    sys.exit(main())
