// Public problem metadata (safe for the browser). Hidden tests live in src/server/ only.

export type Difficulty = "Easy" | "Medium";

export interface Problem {
  id: string;
  title: string;
  difficulty: Difficulty;
  topics: string[];
  statement: string;
  input: string;
  output: string;
  constraints: string[];
  examples: { input: string; output: string; note?: string }[];
}

export const PROBLEMS: Problem[] = [
  {
    id: "two-sum",
    title: "Two Sum",
    difficulty: "Easy",
    topics: ["Array", "Hash map"],
    statement:
      "Given an array of integers and a target, find the two different positions whose values add up to the target. Exactly one such pair exists.",
    input: "Line 1: n. Line 2: n integers. Line 3: target.",
    output: "The two indices in ascending order, separated by a space.",
    constraints: ["2 ≤ n ≤ 20,000", "|value| ≤ 10^9 (fits in a 64-bit integer)", "Exactly one valid pair"],
    examples: [{ input: "4\n2 7 11 15\n9", output: "0 1", note: "2 + 7 = 9" }],
  },
  {
    id: "valid-parentheses",
    title: "Valid Parentheses",
    difficulty: "Easy",
    topics: ["Stack", "String"],
    statement:
      "A string contains only the characters ( ) [ ] { }. It is valid if every bracket is closed by the same type, in the correct order.",
    input: "One line: the string (1 to 100,000 characters).",
    output: "true if the string is valid, otherwise false.",
    constraints: ["1 ≤ length ≤ 100,000"],
    examples: [
      { input: "()[]{}", output: "true" },
      { input: "([)]", output: "false" },
    ],
  },
  {
    id: "merge-intervals",
    title: "Merge Intervals",
    difficulty: "Medium",
    topics: ["Sorting", "Intervals"],
    statement:
      "Merge all overlapping intervals. Intervals that touch (one ends where the next starts) are merged too. Print the result sorted by start.",
    input: "Line 1: n. Then n lines, each with two integers: start end.",
    output: "One merged interval per line as: start end.",
    constraints: ["1 ≤ n ≤ 3,000", "start ≤ end", "|value| ≤ 10^9"],
    examples: [{ input: "4\n1 3\n2 6\n8 10\n15 18", output: "1 6\n8 10\n15 18" }],
  },
  {
    id: "longest-substring",
    title: "Longest Substring Without Repeating Characters",
    difficulty: "Medium",
    topics: ["Sliding window", "Hash map"],
    statement: "Find the length of the longest substring that contains no repeated character.",
    input: "One line: the string (1 to 100,000 characters, no spaces).",
    output: "A single integer.",
    constraints: ["1 ≤ length ≤ 100,000", "Letters and digits only"],
    examples: [
      { input: "abcabcbb", output: "3", note: "abc" },
      { input: "pwwkew", output: "3", note: "wke" },
    ],
  },
  {
    id: "number-of-islands",
    title: "Number of Islands",
    difficulty: "Medium",
    topics: ["Graph", "BFS / DFS"],
    statement:
      "A grid of 1 (land) and 0 (water). An island is a group of land cells connected horizontally or vertically. Count the islands.",
    input: "Line 1: rows cols. Then rows lines, each a string of cols characters (0 or 1).",
    output: "A single integer.",
    constraints: ["1 ≤ rows, cols ≤ 300", "Deep recursion can overflow the stack on large grids"],
    examples: [{ input: "4 5\n11000\n11000\n00100\n00011", output: "3" }],
  },
];

export const getProblem = (id: unknown): Problem | undefined => PROBLEMS.find((p) => p.id === id);
