// Language table shared by both backends.
// `vmemKb`: address-space cap via ulimit -v. Skipped for runtimes that reserve huge virtual
// ranges up front (V8, JVM); those are bounded by heap flags here and by cgroups in Docker mode.
export const LANGUAGES = {
  javascript: {
    file: "main.js",
    run: ["node", "--max-old-space-size=192", "main.js"],
    vmemKb: null,
  },
  typescript: {
    // Node strips types natively (no type checking), which is enough for interview-style code.
    file: "main.ts",
    run: ["node", "--max-old-space-size=192", "main.ts"],
    vmemKb: null,
  },
  python: {
    file: "main.py",
    run: ["python3", "-I", "main.py"],
    vmemKb: 524288,
  },
  java: {
    file: "Main.java",
    compile: ["javac", "-J-Xmx256m", "-encoding", "UTF-8", "Main.java"],
    run: ["java", "-Xmx128m", "-Xss16m", "-XX:+UseSerialGC", "-XX:TieredStopAtLevel=1", "Main"],
    vmemKb: null,
  },
  cpp: {
    file: "main.cpp",
    compile: ["g++", "-O2", "-std=c++17", "-o", "main", "main.cpp"],
    run: ["./main"],
    vmemKb: 524288,
  },
};

export const isSupported = (id) => Object.prototype.hasOwnProperty.call(LANGUAGES, id);
