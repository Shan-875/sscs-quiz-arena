import React from 'react';

function getGateDimensions(type) {
  if (type === 'NOT') {
    return { inLeftOffset: 22, outRightOffset: 28, hasBubble: true };
  }
  const hasBubble = type === 'NAND' || type === 'NOR' || type === 'XNOR';
  const isCurvedLeft = type === 'OR' || type === 'NOR' || type === 'XOR' || type === 'XNOR';
  return {
    inLeftOffset: isCurvedLeft ? 22 : 28,
    outRightOffset: hasBubble ? 38 : 28,
    hasBubble,
  };
}

function GateShape({ gate }) {
  const { x, y, type, id, isOutput } = gate;
  const strokeClass = 'stroke-indigo-400 dark:stroke-indigo-300';
  const fillClass = 'fill-slate-900/95 dark:fill-slate-900';

  if (type === 'NOT') {
    return (
      <g>
        <polygon
          points={`${x - 22},${y - 18} ${x - 22},${y + 18} ${x + 16},${y}`}
          className={`${fillClass} ${strokeClass}`}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <circle cx={x + 22} cy={y} r="5" className={`${fillClass} ${strokeClass}`} strokeWidth="2.2" />
        <text
          x={x - 9}
          y={y + 4}
          textAnchor="middle"
          className="fill-cyan-300 font-mono text-[10px] font-bold"
        >
          NOT
        </text>
        {!isOutput && (
          <text x={x} y={y - 24} textAnchor="middle" className="fill-slate-400 font-mono text-[10px] font-bold">
            {id}
          </text>
        )}
      </g>
    );
  }

  const isAnd = type === 'AND' || type === 'NAND';
  const isXor = type === 'XOR' || type === 'XNOR';
  const hasBubble = type === 'NAND' || type === 'NOR' || type === 'XNOR';

  let bodyPath = '';
  if (isAnd) {
    // Classic D-shape AND gate
    bodyPath = `M ${x - 28} ${y - 22} L ${x} ${y - 22} A 28 22 0 0 1 ${x} ${y + 22} L ${x - 28} ${y + 22} Z`;
  } else {
    // Curved OR/XOR body
    bodyPath = `M ${x - 28} ${y - 22} Q ${x - 14} ${y} ${x - 28} ${y + 22} Q ${x + 6} ${y + 22} ${x + 28} ${y} Q ${x + 6} ${y - 22} ${x - 28} ${y - 22} Z`;
  }

  return (
    <g>
      {isXor && (
        <path
          d={`M ${x - 35} ${y - 22} Q ${x - 21} ${y} ${x - 35} ${y + 22}`}
          fill="none"
          className={strokeClass}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      )}
      <path d={bodyPath} className={`${fillClass} ${strokeClass}`} strokeWidth="2.2" strokeLinejoin="round" />
      {hasBubble && (
        <circle cx={x + 33} cy={y} r="5" className={`${fillClass} ${strokeClass}`} strokeWidth="2.2" />
      )}
      <text
        x={x + (isAnd ? -4 : 1)}
        y={y + 4}
        textAnchor="middle"
        className="fill-amber-300 font-mono text-[10px] font-bold tracking-tight"
      >
        {type}
      </text>
      {!isOutput && (
        <text x={x} y={y - 27} textAnchor="middle" className="fill-slate-400 font-mono text-[10px] font-bold">
          {id}
        </text>
      )}
    </g>
  );
}

export default function CircuitDiagram({ spec, answerReveal = null }) {
  if (!spec || !Array.isArray(spec.inputs) || !Array.isArray(spec.gates)) {
    return null;
  }

  const maxY = Math.max(
    185,
    ...spec.inputs.map((i) => i.y + 36),
    ...spec.gates.map((g) => g.y + 40)
  );

  // Map every node ID to its output pin coordinates
  const outputPinMap = {};
  for (const inp of spec.inputs) {
    outputPinMap[inp.id] = { x: 80, y: inp.y };
  }
  for (const gate of spec.gates) {
    const dims = getGateDimensions(gate.type);
    outputPinMap[gate.id] = { x: gate.x + dims.outRightOffset, y: gate.y };
  }

  // Count how many times each source feeds a wire (to render fan-out dots)
  const usageCount = {};
  for (const gate of spec.gates) {
    for (const srcId of gate.in || []) {
      usageCount[srcId] = (usageCount[srcId] || 0) + 1;
    }
  }

  const outputGate = spec.gates.find((g) => g.isOutput) || spec.gates[spec.gates.length - 1];
  const finalOutPin = outputGate ? outputPinMap[outputGate.id] : { x: 430, y: 105 };

  // Build orthogonal wires
  const wires = [];
  spec.gates.forEach((gate, gIdx) => {
    const dims = getGateDimensions(gate.type);
    const inList = gate.in || [];
    const targetX = gate.x - dims.inLeftOffset - (gate.type === 'XOR' || gate.type === 'XNOR' ? 4 : 0);

    inList.forEach((srcId, slotIdx) => {
      const src = outputPinMap[srcId];
      if (!src) return;
      const targetY = inList.length === 1 ? gate.y : slotIdx === 0 ? gate.y - 11 : gate.y + 11;
      const midX = Math.round(src.x + (targetX - src.x) * (0.45 + gIdx * 0.04));

      const pathD =
        Math.abs(src.y - targetY) < 2
          ? `M ${src.x} ${src.y} L ${targetX} ${targetY}`
          : `M ${src.x} ${src.y} L ${midX} ${src.y} L ${midX} ${targetY} L ${targetX} ${targetY}`;

      wires.push({
        key: `${gate.id}-${slotIdx}-${srcId}`,
        d: pathD,
        dot: usageCount[srcId] > 1 && slotIdx === 0 ? { x: midX, y: src.y } : null,
      });
    });
  });

  const outBoxX = 505;
  const outBoxY = finalOutPin.y;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-700/80 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950/90 p-3 shadow-inner sm:p-4">
      <svg
        viewBox={`0 0 570 ${maxY}`}
        className="mx-auto h-auto w-full max-w-[570px] select-none"
        role="img"
        aria-label="Digital logic circuit schematic"
      >
        <defs>
          <pattern id="circuitGrid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth="1" />
          </pattern>
        </defs>

        <rect width="570" height={maxY} rx="12" fill="url(#circuitGrid)" />

        {/* Wires */}
        {wires.map((w) => (
          <g key={w.key}>
            <path
              d={w.d}
              fill="none"
              className="stroke-cyan-400/75"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {w.dot && <circle cx={w.dot.x} cy={w.dot.y} r="3.5" className="fill-cyan-300" />}
          </g>
        ))}

        {/* Final output wire */}
        <line
          x1={finalOutPin.x}
          y1={finalOutPin.y}
          x2={outBoxX - 24}
          y2={outBoxY}
          className="stroke-emerald-400/80"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* Input Pins */}
        {spec.inputs.map((inp) => {
          const isOne = Number(inp.val) === 1;
          return (
            <g key={inp.id}>
              <rect
                x="14"
                y={inp.y - 16}
                width="66"
                height="32"
                rx="9"
                className={
                  isOne
                    ? 'fill-emerald-500/20 stroke-emerald-400'
                    : 'fill-slate-800/90 stroke-slate-500'
                }
                strokeWidth="1.8"
              />
              <text
                x="47"
                y={inp.y + 4}
                textAnchor="middle"
                className={`font-mono text-xs font-bold ${isOne ? 'fill-emerald-300' : 'fill-slate-200'}`}
              >
                {inp.id}: {inp.val}
              </text>
              <circle cx="80" cy={inp.y} r="3" className="fill-cyan-300" />
            </g>
          );
        })}

        {/* Logic Gates */}
        {spec.gates.map((gate) => (
          <GateShape key={gate.id} gate={gate} />
        ))}

        {/* Final Output Box (? or Answer) */}
        <g>
          <rect
            x={outBoxX - 24}
            y={outBoxY - 22}
            width="48"
            height="44"
            rx="12"
            className={
              answerReveal !== null
                ? 'fill-emerald-500/25 stroke-emerald-400'
                : 'fill-indigo-500/25 stroke-amber-400'
            }
            strokeWidth="2.2"
          />
          <text
            x={outBoxX}
            y={outBoxY + 6}
            textAnchor="middle"
            className={`font-mono text-lg font-extrabold ${
              answerReveal !== null ? 'fill-emerald-300' : 'fill-amber-300'
            }`}
          >
            {answerReveal !== null ? answerReveal : '?'}
          </text>
          <text
            x={outBoxX}
            y={outBoxY - 28}
            textAnchor="middle"
            className="fill-slate-400 font-mono text-[9px] font-bold uppercase"
          >
            Output
          </text>
        </g>
      </svg>
    </div>
  );
}
