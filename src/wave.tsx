/** Ambient wave for the Home screen: fine flowing lines that twist through a pinch and fan out again. Decorative only. */
const N = 36, P = 96, VW = 600, VH = 200;

const LINES: string[] = (() => {
  const out: string[] = [];
  for (let i = 0; i < N; i++) {
    const t = (i / (N - 1)) * 2 - 1;
    let d = '';
    for (let k = 0; k <= P; k++) {
      const x = k / P;
      const centre = 104 - 40 * x + 15 * Math.sin(x * 6.4 + 0.4);
      const width = 56 * Math.sin(Math.abs(x - 0.64) * 4.6) * (0.35 + 0.65 * Math.min(1, x * 3)) + 2;
      const ripple = 4 * Math.sin(x * 11 + i * 0.32) * Math.abs(t);
      const y = centre + t * width + ripple;
      d += (k ? 'L' : 'M') + (x * VW).toFixed(1) + ' ' + y.toFixed(1);
    }
    out.push(d);
  }
  return out;
})();

export function HomeWave() {
  return (
    <div className="home-wave" aria-hidden="true">
      <svg viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="none" fill="none">
        <defs>
          <linearGradient id="hw-g" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="currentColor" stopOpacity="0" />
            <stop offset=".3" stopColor="currentColor" stopOpacity=".45" />
            <stop offset=".64" stopColor="currentColor" stopOpacity="1" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".55" />
          </linearGradient>
        </defs>
        <g stroke="url(#hw-g)" strokeWidth="0.8" vectorEffect="non-scaling-stroke">
          {LINES.map((d, i) => <path key={i} d={d} vectorEffect="non-scaling-stroke" strokeOpacity={0.35 + 0.65 * (1 - Math.abs((i / (N - 1)) * 2 - 1))} />)}
        </g>
      </svg>
    </div>
  );
}
