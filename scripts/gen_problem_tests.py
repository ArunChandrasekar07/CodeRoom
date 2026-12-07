#!/usr/bin/env python3
"""Generates hidden test cases for the problem bank (seeded, reproducible).

Run:  python3 scripts/gen_problem_tests.py
Writes: src/server/problem-tests.json

The reference solutions below are one implementation; tests/problems.test.mjs re-checks every
case against an independent JavaScript implementation so a bug in either side is caught.
"""
import json
import random
from collections import deque
from pathlib import Path

rng = random.Random(20261206)
OUT = Path(__file__).resolve().parent.parent / "src" / "server" / "problem-tests.json"


# ---------- two-sum ----------
def two_sum(nums, target):
    seen = {}
    for i, n in enumerate(nums):
        if target - n in seen:
            return seen[target - n], i
        seen[n] = i


def ts_case(name, nums, target):
    return {
        "name": name,
        "input": f"{len(nums)}\n{' '.join(map(str, nums))}\n{target}\n",
        "expected": "%d %d" % two_sum(nums, target),
    }


def unique_pair_array(n):
    while True:
        nums = rng.sample(range(-10**9, 10**9), n)
        i, j = sorted(rng.sample(range(n), 2))
        target = nums[i] + nums[j]
        seen = {v: k for k, v in enumerate(nums)}
        pairs = sum(1 for k, v in enumerate(nums) if (target - v) in seen and seen[target - v] > k)
        if pairs == 1:
            return nums, target


def gen_two_sum():
    cases = [
        ts_case("basic", [2, 7, 11, 15], 9),
        ts_case("answer not at the start", [3, 2, 4], 6),
        ts_case("duplicate values", [3, 3], 6),
        ts_case("negatives and zero target", [-3, 4, 3, 90], 0),
        ts_case("answer at the end", [1, 5, 9, 14, 20, 31], 51),
    ]
    for n in (200, 20000):
        nums, target = unique_pair_array(n)
        cases.append(ts_case(f"random n={n}", nums, target))
    return cases


# ---------- valid-parentheses ----------
PAIRS = {")": "(", "]": "[", "}": "{"}


def valid_parens(s):
    st = []
    for ch in s:
        if ch in PAIRS:
            if not st or st.pop() != PAIRS[ch]:
                return False
        else:
            st.append(ch)
    return not st


def vp_case(name, s):
    return {"name": name, "input": s + "\n", "expected": "true" if valid_parens(s) else "false"}


def random_valid(n_pairs):
    out, st, opens = [], [], 0
    while opens < n_pairs or st:
        if opens < n_pairs and (not st or rng.random() < 0.5):
            c = rng.choice("([{")
            st.append(c)
            out.append(c)
            opens += 1
        else:
            out.append({"(": ")", "[": "]", "{": "}"}[st.pop()])
    return "".join(out)


def gen_valid_parens():
    good = random_valid(5000)
    bad = list(good)
    bad[len(bad) // 2] = "}" if bad[len(bad) // 2] != "}" else ")"
    return [
        vp_case("simple pair", "()"),
        vp_case("all kinds", "()[]{}"),
        vp_case("mismatched", "(]"),
        vp_case("interleaved", "([)]"),
        vp_case("nested", "{[]}"),
        vp_case("only closer", ")"),
        vp_case("only openers", "((((("),
        vp_case("extra closer at end", "()())"),
        vp_case("deep balanced", "(" * 50000 + ")" * 50000),
        vp_case("random valid, large", good),
        vp_case("random invalid, large", "".join(bad)),
    ]


# ---------- merge-intervals ----------
def merge(iv):
    iv = sorted(iv)
    out = [list(iv[0])]
    for s, e in iv[1:]:
        if s <= out[-1][1]:
            out[-1][1] = max(out[-1][1], e)
        else:
            out.append([s, e])
    return out


def mi_case(name, iv):
    shuffled = list(iv)
    rng.shuffle(shuffled)
    inp = f"{len(shuffled)}\n" + "".join(f"{s} {e}\n" for s, e in shuffled)
    return {"name": name, "input": inp, "expected": "\n".join(f"{s} {e}" for s, e in merge(iv))}


def gen_merge_intervals():
    big = []
    for _ in range(3000):
        s = rng.randint(-100000, 100000)
        big.append((s, s + rng.randint(0, 40)))
    return [
        mi_case("classic", [(1, 3), (2, 6), (8, 10), (15, 18)]),
        mi_case("touching endpoints merge", [(1, 4), (4, 5)]),
        mi_case("unsorted input", [(1, 4), (0, 4)]),
        mi_case("single interval", [(5, 7)]),
        mi_case("one swallows the rest", [(1, 10), (2, 3), (4, 5), (6, 9)]),
        mi_case("negative values", [(-10, -1), (-5, 3), (4, 6)]),
        mi_case("point intervals", [(2, 2), (2, 2), (3, 3)]),
        mi_case("random n=3000", big),
    ]


# ---------- longest-substring ----------
def longest_unique(s):
    last, start, best = {}, 0, 0
    for i, ch in enumerate(s):
        if ch in last and last[ch] >= start:
            start = last[ch] + 1
        last[ch] = i
        best = max(best, i - start + 1)
    return best


def ls_case(name, s):
    return {"name": name, "input": s + "\n", "expected": str(longest_unique(s))}


def gen_longest_substring():
    rnd = "".join(rng.choice("abcdefghijklmnopqrstuvwxyz0123456789") for _ in range(100000))
    return [
        ls_case("classic", "abcabcbb"),
        ls_case("all same", "bbbbb"),
        ls_case("pwwkew", "pwwkew"),
        ls_case("single char", "a"),
        ls_case("window must not move backwards", "abba"),
        ls_case("dvdf", "dvdf"),
        ls_case("whole string unique", "abcdefghijklmnopqrstuvwxyz"),
        ls_case("random large", rnd),
        ls_case("long repeating", "ab" * 50000),
    ]


# ---------- number-of-islands ----------
def islands(grid):
    r, c = len(grid), len(grid[0])
    seen = [[False] * c for _ in range(r)]
    count = 0
    for i in range(r):
        for j in range(c):
            if grid[i][j] == "1" and not seen[i][j]:
                count += 1
                q = deque([(i, j)])
                seen[i][j] = True
                while q:
                    x, y = q.popleft()
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < r and 0 <= ny < c and grid[nx][ny] == "1" and not seen[nx][ny]:
                            seen[nx][ny] = True
                            q.append((nx, ny))
    return count


def isl_case(name, rows):
    return {
        "name": name,
        "input": f"{len(rows)} {len(rows[0])}\n" + "\n".join(rows) + "\n",
        "expected": str(islands(rows)),
    }


def rand_grid(r, c, p):
    return ["".join("1" if rng.random() < p else "0" for _ in range(c)) for _ in range(r)]


def serpentine(r, c):
    """One long winding island (depth ~r*c/2 for any DFS order), so naive recursion overflows."""
    rows = []
    for i in range(r):
        if i % 2 == 0:
            rows.append("1" * c)
        else:
            gap = c - 1 if (i // 2) % 2 == 0 else 0
            row = ["0"] * c
            row[gap] = "1"
            rows.append("".join(row))
    return rows


def gen_islands():
    return [
        isl_case("one big island", ["11110", "11010", "11000", "00000"]),
        isl_case("three islands", ["11000", "11000", "00100", "00011"]),
        isl_case("single land cell", ["1"]),
        isl_case("single water cell", ["0"]),
        isl_case("diagonals do not connect", ["10", "01"]),
        isl_case("checkerboard", ["10101", "01010", "10101", "01010", "10101"]),
        isl_case("single row", ["1011011"]),
        isl_case("random 60x60", rand_grid(60, 60, 0.45)),
        isl_case("random 300x300", rand_grid(300, 300, 0.5)),
        isl_case("serpentine island, ~45k cells deep", serpentine(299, 300)),
        isl_case("all land 300x300", ["1" * 300] * 300),
    ]


def main():
    data = {
        "two-sum": gen_two_sum(),
        "valid-parentheses": gen_valid_parens(),
        "merge-intervals": gen_merge_intervals(),
        "longest-substring": gen_longest_substring(),
        "number-of-islands": gen_islands(),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, indent=1) + "\n")
    for pid, cases in data.items():
        print(f"{pid}: {len(cases)} cases")


if __name__ == "__main__":
    main()
