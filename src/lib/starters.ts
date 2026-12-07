import type { LanguageId } from "./languages";

type Starters = Record<LanguageId, string>;

// Every starter reads the problem's stdin format and prints the answer; candidates only fill in the TODO.
// (String.raw keeps the backslashes in "\n" literal.)

const FREE: Starters = {
  javascript: String.raw`const input = require("fs").readFileSync(0, "utf8");
console.log("Hello, CodeRoom!");
if (input.trim()) console.log("stdin:", input.trim());
`,
  typescript: String.raw`const input: string = require("fs").readFileSync(0, "utf8");
console.log("Hello, CodeRoom!");
if (input.trim()) console.log("stdin:", input.trim());
`,
  python: String.raw`import sys

data = sys.stdin.read()
print("Hello, CodeRoom!")
if data.strip():
    print("stdin:", data.strip())
`,
  java: String.raw`public class Main {
    public static void main(String[] args) {
        System.out.println("Hello, CodeRoom!");
    }
}
`,
  cpp: String.raw`#include <bits/stdc++.h>
using namespace std;

int main() {
    cout << "Hello, CodeRoom!" << endl;
    return 0;
}
`,
};

const TWO_SUM: Starters = {
  javascript: String.raw`const lines = require("fs").readFileSync(0, "utf8").split("\n");
const nums = lines[1].trim().split(/\s+/).map(Number);
const target = Number(lines[2]);

function twoSum(nums, target) {
  // TODO: return [i, j] with i < j
  return [];
}

const [i, j] = twoSum(nums, target);
console.log(i + " " + j);
`,
  typescript: String.raw`const lines: string[] = require("fs").readFileSync(0, "utf8").split("\n");
const nums: number[] = lines[1].trim().split(/\s+/).map(Number);
const target: number = Number(lines[2]);

function twoSum(nums: number[], target: number): [number, number] {
  // TODO: return [i, j] with i < j
  return [-1, -1];
}

const [i, j] = twoSum(nums, target);
console.log(i + " " + j);
`,
  python: String.raw`import sys


def two_sum(nums, target):
    # TODO: return (i, j) with i < j
    return (-1, -1)


data = sys.stdin.read().split("\n")
nums = list(map(int, data[1].split()))
target = int(data[2])
i, j = two_sum(nums, target)
print(i, j)
`,
  java: String.raw`import java.io.*;
import java.util.*;

public class Main {
    static int[] twoSum(long[] nums, long target) {
        // TODO: return {i, j} with i < j
        return new int[] {-1, -1};
    }

    public static void main(String[] args) throws IOException {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        int n = Integer.parseInt(br.readLine().trim());
        StringTokenizer st = new StringTokenizer(br.readLine());
        long[] nums = new long[n];
        for (int i = 0; i < n; i++) nums[i] = Long.parseLong(st.nextToken());
        long target = Long.parseLong(br.readLine().trim());
        int[] r = twoSum(nums, target);
        System.out.println(r[0] + " " + r[1]);
    }
}
`,
  cpp: String.raw`#include <bits/stdc++.h>
using namespace std;

pair<int, int> twoSum(const vector<long long>& nums, long long target) {
    // TODO: return {i, j} with i < j
    return {-1, -1};
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n;
    cin >> n;
    vector<long long> nums(n);
    for (auto& x : nums) cin >> x;
    long long target;
    cin >> target;
    auto [i, j] = twoSum(nums, target);
    cout << i << " " << j << "\n";
    return 0;
}
`,
};

const VALID_PARENS: Starters = {
  javascript: String.raw`const s = require("fs").readFileSync(0, "utf8").split("\n")[0].trim();

function isValid(s) {
  // TODO
  return false;
}

console.log(isValid(s) ? "true" : "false");
`,
  typescript: String.raw`const s: string = require("fs").readFileSync(0, "utf8").split("\n")[0].trim();

function isValid(s: string): boolean {
  // TODO
  return false;
}

console.log(isValid(s) ? "true" : "false");
`,
  python: String.raw`import sys


def is_valid(s):
    # TODO
    return False


s = sys.stdin.readline().strip()
print("true" if is_valid(s) else "false")
`,
  java: String.raw`import java.io.*;

public class Main {
    static boolean isValid(String s) {
        // TODO
        return false;
    }

    public static void main(String[] args) throws IOException {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        String s = br.readLine().trim();
        System.out.println(isValid(s) ? "true" : "false");
    }
}
`,
  cpp: String.raw`#include <bits/stdc++.h>
using namespace std;

bool isValid(const string& s) {
    // TODO
    return false;
}

int main() {
    string s;
    cin >> s;
    cout << (isValid(s) ? "true" : "false") << "\n";
    return 0;
}
`,
};

const MERGE_INTERVALS: Starters = {
  javascript: String.raw`const lines = require("fs").readFileSync(0, "utf8").split("\n");
const n = Number(lines[0]);
const intervals = [];
for (let i = 1; i <= n; i++) intervals.push(lines[i].trim().split(/\s+/).map(Number));

function merge(intervals) {
  // TODO: return an array of [start, end], sorted by start
  return [];
}

console.log(merge(intervals).map(([s, e]) => s + " " + e).join("\n"));
`,
  typescript: String.raw`const lines: string[] = require("fs").readFileSync(0, "utf8").split("\n");
const n: number = Number(lines[0]);
const intervals: number[][] = [];
for (let i = 1; i <= n; i++) intervals.push(lines[i].trim().split(/\s+/).map(Number));

function merge(intervals: number[][]): number[][] {
  // TODO: return merged intervals, sorted by start
  return [];
}

console.log(merge(intervals).map(([s, e]) => s + " " + e).join("\n"));
`,
  python: String.raw`import sys


def merge(intervals):
    # TODO: return a list of [start, end], sorted by start
    return []


data = sys.stdin.read().split("\n")
n = int(data[0])
intervals = [list(map(int, data[i].split())) for i in range(1, n + 1)]
print("\n".join(f"{s} {e}" for s, e in merge(intervals)))
`,
  java: String.raw`import java.io.*;
import java.util.*;

public class Main {
    static List<long[]> merge(long[][] intervals) {
        // TODO: return merged intervals, sorted by start
        return new ArrayList<>();
    }

    public static void main(String[] args) throws IOException {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        int n = Integer.parseInt(br.readLine().trim());
        long[][] intervals = new long[n][2];
        for (int i = 0; i < n; i++) {
            StringTokenizer st = new StringTokenizer(br.readLine());
            intervals[i][0] = Long.parseLong(st.nextToken());
            intervals[i][1] = Long.parseLong(st.nextToken());
        }
        StringBuilder sb = new StringBuilder();
        for (long[] iv : merge(intervals)) sb.append(iv[0]).append(' ').append(iv[1]).append('\n');
        System.out.print(sb);
    }
}
`,
  cpp: String.raw`#include <bits/stdc++.h>
using namespace std;

vector<pair<long long, long long>> mergeIntervals(vector<pair<long long, long long>> intervals) {
    // TODO: return merged intervals, sorted by start
    return {};
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n;
    cin >> n;
    vector<pair<long long, long long>> intervals(n);
    for (auto& p : intervals) cin >> p.first >> p.second;
    for (auto& p : mergeIntervals(intervals)) cout << p.first << " " << p.second << "\n";
    return 0;
}
`,
};

const LONGEST_SUBSTRING: Starters = {
  javascript: String.raw`const s = require("fs").readFileSync(0, "utf8").split("\n")[0].trim();

function lengthOfLongestSubstring(s) {
  // TODO
  return 0;
}

console.log(lengthOfLongestSubstring(s));
`,
  typescript: String.raw`const s: string = require("fs").readFileSync(0, "utf8").split("\n")[0].trim();

function lengthOfLongestSubstring(s: string): number {
  // TODO
  return 0;
}

console.log(lengthOfLongestSubstring(s));
`,
  python: String.raw`import sys


def length_of_longest_substring(s):
    # TODO
    return 0


s = sys.stdin.readline().strip()
print(length_of_longest_substring(s))
`,
  java: String.raw`import java.io.*;

public class Main {
    static int lengthOfLongestSubstring(String s) {
        // TODO
        return 0;
    }

    public static void main(String[] args) throws IOException {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        String s = br.readLine().trim();
        System.out.println(lengthOfLongestSubstring(s));
    }
}
`,
  cpp: String.raw`#include <bits/stdc++.h>
using namespace std;

int lengthOfLongestSubstring(const string& s) {
    // TODO
    return 0;
}

int main() {
    string s;
    cin >> s;
    cout << lengthOfLongestSubstring(s) << "\n";
    return 0;
}
`,
};

const ISLANDS: Starters = {
  javascript: String.raw`const lines = require("fs").readFileSync(0, "utf8").split("\n");
const [rows, cols] = lines[0].trim().split(/\s+/).map(Number);
const grid = lines.slice(1, 1 + rows).map((l) => l.trim());

function numIslands(grid) {
  // TODO: prefer an iterative BFS or a stack; recursion can overflow on 300x300
  return 0;
}

console.log(numIslands(grid));
`,
  typescript: String.raw`const lines: string[] = require("fs").readFileSync(0, "utf8").split("\n");
const [rows, cols]: number[] = lines[0].trim().split(/\s+/).map(Number);
const grid: string[] = lines.slice(1, 1 + rows).map((l) => l.trim());

function numIslands(grid: string[]): number {
  // TODO: prefer an iterative BFS or a stack; recursion can overflow on 300x300
  return 0;
}

console.log(numIslands(grid));
`,
  python: String.raw`import sys


def num_islands(grid):
    # TODO: prefer an iterative BFS or a stack; recursion can overflow on 300x300
    return 0


data = sys.stdin.read().split("\n")
rows, cols = map(int, data[0].split())
grid = [data[i].strip() for i in range(1, rows + 1)]
print(num_islands(grid))
`,
  java: String.raw`import java.io.*;
import java.util.*;

public class Main {
    static int numIslands(String[] grid) {
        // TODO: prefer an iterative BFS or a stack; recursion can overflow on 300x300
        return 0;
    }

    public static void main(String[] args) throws IOException {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        StringTokenizer st = new StringTokenizer(br.readLine());
        int rows = Integer.parseInt(st.nextToken());
        String[] grid = new String[rows];
        for (int i = 0; i < rows; i++) grid[i] = br.readLine().trim();
        System.out.println(numIslands(grid));
    }
}
`,
  cpp: String.raw`#include <bits/stdc++.h>
using namespace std;

int numIslands(const vector<string>& grid) {
    // TODO: prefer an iterative BFS or a stack; recursion can overflow on 300x300
    return 0;
}

int main() {
    int rows, cols;
    cin >> rows >> cols;
    vector<string> grid(rows);
    for (auto& row : grid) cin >> row;
    cout << numIslands(grid) << "\n";
    return 0;
}
`,
};

const BY_PROBLEM: Record<string, Starters> = {
  "two-sum": TWO_SUM,
  "valid-parentheses": VALID_PARENS,
  "merge-intervals": MERGE_INTERVALS,
  "longest-substring": LONGEST_SUBSTRING,
  "number-of-islands": ISLANDS,
};

export function getStarter(problemId: string | null | undefined, language: LanguageId): string {
  return (problemId && BY_PROBLEM[problemId]?.[language]) || FREE[language];
}

const ALL_STARTERS = new Set<string>([FREE, ...Object.values(BY_PROBLEM)].flatMap((s) => Object.values(s)));

/** True when the buffer is empty or still an untouched template, so it is safe to swap in another one. */
export function isUntouchedStarter(text: string): boolean {
  return text.trim() === "" || ALL_STARTERS.has(text);
}
