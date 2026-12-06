export type LanguageId = "javascript" | "typescript" | "python" | "java" | "cpp";

export interface Language {
  id: LanguageId;
  label: string;
  monaco: string;
  /** Whether code can run today. Others unlock with the Docker sandbox (roadmap phase 3). */
  runnable: boolean;
  starter: string;
}

export const LANGUAGES: Language[] = [
  {
    id: "javascript",
    label: "JavaScript",
    monaco: "javascript",
    runnable: true,
    starter: `// Two Sum — return indices of the two numbers that add up to target.
function twoSum(nums, target) {
  const seen = new Map();
  for (let i = 0; i < nums.length; i++) {
    const need = target - nums[i];
    if (seen.has(need)) return [seen.get(need), i];
    seen.set(nums[i], i);
  }
  return [];
}

console.log(twoSum([2, 7, 11, 15], 9));
`,
  },
  {
    id: "typescript",
    label: "TypeScript",
    monaco: "typescript",
    runnable: false,
    starter: `function twoSum(nums: number[], target: number): number[] {
  const seen = new Map<number, number>();
  for (let i = 0; i < nums.length; i++) {
    const need = target - nums[i];
    if (seen.has(need)) return [seen.get(need)!, i];
    seen.set(nums[i], i);
  }
  return [];
}
`,
  },
  {
    id: "python",
    label: "Python",
    monaco: "python",
    runnable: false,
    starter: `def two_sum(nums: list[int], target: int) -> list[int]:
    seen: dict[int, int] = {}
    for i, n in enumerate(nums):
        if target - n in seen:
            return [seen[target - n], i]
        seen[n] = i
    return []


print(two_sum([2, 7, 11, 15], 9))
`,
  },
  {
    id: "java",
    label: "Java",
    monaco: "java",
    runnable: false,
    starter: `import java.util.*;

public class Main {
    static int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int need = target - nums[i];
            if (seen.containsKey(need)) return new int[] { seen.get(need), i };
            seen.put(nums[i], i);
        }
        return new int[0];
    }

    public static void main(String[] args) {
        System.out.println(Arrays.toString(twoSum(new int[] {2, 7, 11, 15}, 9)));
    }
}
`,
  },
  {
    id: "cpp",
    label: "C++",
    monaco: "cpp",
    runnable: false,
    starter: `#include <bits/stdc++.h>
using namespace std;

vector<int> twoSum(vector<int>& nums, int target) {
    unordered_map<int, int> seen;
    for (int i = 0; i < (int)nums.size(); i++) {
        auto it = seen.find(target - nums[i]);
        if (it != seen.end()) return {it->second, i};
        seen[nums[i]] = i;
    }
    return {};
}

int main() {
    vector<int> v = {2, 7, 11, 15};
    auto r = twoSum(v, 9);
    cout << r[0] << " " << r[1] << endl;
}
`,
  },
];

export const getLanguage = (id: string): Language => LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0];
