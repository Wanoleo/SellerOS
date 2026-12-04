"""Initialize a fresh isolated fixture run; never erase persistent demo/user data.

Every seed_demo invocation already owns a fresh MemoryRepository. This convenience
entry point does not delete files, collections, accounts or existing app state.
"""

from seed_demo import main

if __name__ == "__main__":
    raise SystemExit(main())
