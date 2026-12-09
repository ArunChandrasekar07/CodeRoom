/** Static, decorative preview of the editor UI for the landing hero. */
export function HeroPreview() {
  return (
    <div className="relative mx-auto mt-16 w-full max-w-4xl animate-rise text-left [animation-delay:200ms]" aria-hidden>
      <div className="hero-glow absolute -inset-x-10 -top-10 h-72 rounded-full bg-brand/20 blur-[110px]" />
      <div className="hero-tilt relative overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_30px_120px_-30px_rgba(124,140,255,0.4)]">
        <div className="flex items-center justify-between border-b border-line bg-elevated/60 px-4 py-3">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
          </div>
          <span className="font-mono text-xs text-muted">k7x-m2q-p9d · two-sum.js</span>
          <div className="flex -space-x-2">
            <span className="grid h-6 w-6 place-items-center rounded-full border-2 border-surface bg-brand text-[10px] font-bold text-bg">A</span>
            <span className="grid h-6 w-6 place-items-center rounded-full border-2 border-surface bg-accent text-[10px] font-bold text-bg">G</span>
          </div>
        </div>
        <div className="grid md:grid-cols-[1fr_260px]">
          <pre className="overflow-hidden p-5 font-mono text-[13px] leading-6 text-slate-300">
            <code>
              <span className="text-subtle">1 </span>
              <span className="text-brand-soft">function</span> <span className="text-accent">twoSum</span>(nums, target) {"{"}
              {"\n"}
              <span className="text-subtle">2 </span>
              {"  "}
              <span className="text-brand-soft">const</span> seen = <span className="text-brand-soft">new</span> Map();
              {"\n"}
              <span className="text-subtle">3 </span>
              {"  "}
              <span className="text-brand-soft">for</span> (<span className="text-brand-soft">let</span> i = 0; i {"<"} nums.length; i++) {"{"}
              {"\n"}
              <span className="text-subtle">4 </span>
              {"    "}
              <span className="text-brand-soft">const</span> need = target - nums[i];
              <span className="ml-1 inline-block rounded bg-accent px-1.5 text-[10px] font-semibold text-bg">Grace</span>
              <span className="inline-block h-4 w-0.5 translate-y-0.5 animate-blink bg-accent" />
              {"\n"}
              <span className="text-subtle">5 </span>
              {"    "}
              <span className="text-brand-soft">if</span> (seen.has(need)) <span className="text-brand-soft">return</span> [seen.get(need), i];
              {"\n"}
              <span className="text-subtle">6 </span>
              {"    "}seen.set(nums[i], i);
              {"\n"}
              <span className="text-subtle">7 </span>
              {"  "}
              {"}"}
              {"\n"}
              <span className="text-subtle">8 </span>
              {"}"}
            </code>
          </pre>
          <div className="border-t border-line bg-bg/60 p-5 font-mono text-xs md:border-l md:border-t-0">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-muted">OUTPUT</span>
              <span className="rounded bg-accent/15 px-2 py-0.5 text-accent">12 ms</span>
            </div>
            <p className="text-slate-300">[ 0, 1 ]</p>
            <p className="mt-6 text-muted">TESTS</p>
            <ul className="mt-2 space-y-1.5">
              <li className="flex justify-between text-accent"><span>✓ basic</span><span>2ms</span></li>
              <li className="flex justify-between text-accent"><span>✓ duplicates</span><span>1ms</span></li>
              <li className="flex justify-between text-accent"><span>✓ no solution</span><span>1ms</span></li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
