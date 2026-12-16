/** Kolodka chizmasi (maket `.kt-chizma`): o'lcham chiziqlari bilan sxematik plastina. */
export function PadDrawing({
  width,
  height,
  code,
  label,
}: {
  width: number;
  height: number;
  code: string;
  label: string;
}) {
  return (
    <div className="ct-drawing">
      <svg viewBox="0 0 350 180" role="img" aria-label={label}>
        <path className="ct-d-plate" d="M30 130 Q30 40 165 34 Q300 40 300 130 L300 146 L30 146 Z" />
        <path
          className="ct-d-lining"
          d="M42 126 Q44 56 165 50 Q286 56 288 126 L288 134 L42 134 Z"
        />
        <path className="ct-d-slot" d="M165 50 V134 M104 54 V134 M226 54 V134" />
        <circle className="ct-d-hole" cx="62" cy="140" r="4" />
        <circle className="ct-d-hole" cx="268" cy="140" r="4" />
        <path className="ct-d-dim" d="M30 160 H300 M30 156 V164 M300 156 V164" />
        <path className="ct-d-dim" d="M322 34 V146 M318 34 H326 M318 146 H326" />
        <text x="165" y="174" textAnchor="middle">
          {width} mm
        </text>
        <text x="0" y="0" textAnchor="middle" transform="translate(338 90) rotate(90)">
          {height} mm
        </text>
        <text className="ct-d-code" x="165" y="100" textAnchor="middle">
          {code}
        </text>
      </svg>
    </div>
  );
}
