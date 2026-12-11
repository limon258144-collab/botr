import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  Clock,
  MessageSquare,
  Minus,
  Plus,
  Search,
  Trash2
} from 'lucide-react';
import { Language, MemoryEntry } from '../types/trading';
import { formatDateTime } from '../utils/passkeyStorage';
import { playSoundFx } from '../utils/soundFx';

interface MemoryNetworkViewProps {
  lang: Language;
  memories: MemoryEntry[];
  soundEnabled: boolean;
  onBack: () => void;
  onDeleteMemory: (id: string) => void;
  onAddMemory: (text: string) => void;
  onAskAboutMemory: (text: string) => void;
}

interface BrainNode {
  x: number;
  y: number;
  z: number;
  memoryIndex?: number;
}

function generateBrainConstellation(): { nodes: BrainNode[]; edges: [number, number][] } {
  const nodes: BrainNode[] = [];
  // Generate 78 anatomical brain-shaped 3D points (side profile silhouette)
  for (let i = 0; i < 78; i++) {
    const u = ((i * 37) % 100) / 100;
    const v = ((i * 73) % 100) / 100;
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);

    // Brain ellipsoid base + frontal/temporal/cerebellum shaping
    let rx = Math.sin(phi) * Math.cos(theta) * 0.42;
    let ry = Math.cos(phi) * 0.31;
    const rz = Math.sin(phi) * Math.sin(theta) * 0.32;

    // Slight arch & cerebellum dip at bottom-right
    if (ry > 0.08 && rx > 0.05) {
      ry *= 1.12;
    }
    if (rx < -0.18 && ry > 0.05) {
      rx *= 0.88;
    }

    nodes.push({ x: rx, y: ry - 0.04, z: rz });
  }

  // Stem nodes
  for (let s = 0; s < 6; s++) {
    nodes.push({
      x: 0.1 + s * 0.015,
      y: 0.25 + s * 0.032,
      z: (s % 2 === 0 ? 1 : -1) * 0.04
    });
  }

  const edges: [number, number][] = [];
  for (let i = 0; i < nodes.length; i++) {
    let linked = 0;
    for (let j = i + 1; j < nodes.length; j++) {
      const dx = nodes[i].x - nodes[j].x;
      const dy = nodes[i].y - nodes[j].y;
      const dz = nodes[i].z - nodes[j].z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 0.24 && linked < 5) {
        edges.push([i, j]);
        linked++;
      }
    }
  }

  return { nodes, edges };
}

export const MemoryNetworkView: React.FC<MemoryNetworkViewProps> = ({
  lang,
  memories,
  soundEnabled,
  onBack,
  onDeleteMemory,
  onAddMemory,
  onAskAboutMemory
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newNote, setNewNote] = useState('');
  const [showAddNote, setShowAddNote] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const projectedRef = useRef<Array<{ sx: number; sy: number; memoryId?: string }>>([]);
  const constellation = useMemo(() => generateBrainConstellation(), []);

  const filteredMemories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return memories;
    return memories.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        (m.textEn && m.textEn.toLowerCase().includes(q)) ||
        (m.asset && m.asset.toLowerCase().includes(q))
    );
  }, [memories, searchQuery]);

  const selectedMemory = useMemo(
    () => memories.find((m) => m.id === selectedId) || null,
    [memories, selectedId]
  );

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const selectedMemoryRef = useRef(selectedMemory);
  selectedMemoryRef.current = selectedMemory;
  const filteredRef = useRef(filteredMemories);
  filteredRef.current = filteredMemories;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const start = performance.now();
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const render = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(240, Math.round(rect.width * dpr));
      const height = Math.max(280, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      ctx.clearRect(0, 0, width, height);
      const t = reduceMotion ? 0 : (now - start) / 1000;
      const curZoom = selectedMemoryRef.current ? 1.55 : zoomRef.current;
      const activeMemories = filteredRef.current;

      // Holographic Floor Pedestal Rings (Screen 3)
      if (!selectedMemoryRef.current) {
        const pedY = height * 0.82;
        const pedX = width * 0.5;
        const beamGrad = ctx.createRadialGradient(pedX, pedY, 4 * dpr, pedX, pedY, width * 0.25);
        beamGrad.addColorStop(0, 'rgba(0, 255, 136, 0.55)');
        beamGrad.addColorStop(0.5, 'rgba(16, 185, 129, 0.14)');
        beamGrad.addColorStop(1, 'rgba(2, 8, 5, 0)');
        ctx.fillStyle = beamGrad;
        ctx.fillRect(0, height * 0.55, width, height * 0.45);

        [0.14, 0.22, 0.31].forEach((r, idx) => {
          ctx.strokeStyle = `rgba(0, 255, 136, ${0.55 - idx * 0.15})`;
          ctx.lineWidth = (1.5 - idx * 0.3) * dpr;
          ctx.beginPath();
          ctx.ellipse(pedX, pedY, width * r, height * (r * 0.24), 0, 0, Math.PI * 2);
          ctx.stroke();
        });
      }

      const angleY = selectedMemoryRef.current ? 0.3 : t * 0.22;
      const cosA = Math.cos(angleY);
      const sinA = Math.sin(angleY);
      const scale = Math.min(width, height) * 0.72 * curZoom;
      const cx = width * 0.5;
      const cy = selectedMemoryRef.current ? height * 0.36 : height * 0.44;

      const proj: Array<{ sx: number; sy: number; depth: number; memoryId?: string }> =
        constellation.nodes.map((node, idx) => {
          const rx = node.x * cosA - node.z * sinA;
          const rz = node.x * sinA + node.z * cosA;
          const sx = cx + rx * scale;
          const sy = cy + node.y * scale;
          const mem = activeMemories[idx % Math.max(1, activeMemories.length)];
          const assignedMemoryId =
            activeMemories.length > 0 && idx < activeMemories.length * 3 ? mem?.id : undefined;
          return { sx, sy, depth: rz, memoryId: assignedMemoryId };
        });

      projectedRef.current = proj.map((p) => ({
        sx: p.sx / dpr,
        sy: p.sy / dpr,
        memoryId: p.memoryId
      }));

      // Synaptic Edges
      ctx.lineWidth = 0.85 * dpr;
      for (const [a, b] of constellation.edges) {
        const pa = proj[a];
        const pb = proj[b];
        const alpha = 0.14 + ((pa.depth + pb.depth + 0.8) / 1.6) * 0.28;
        ctx.strokeStyle = `rgba(16, 255, 136, ${Math.max(0.08, Math.min(0.55, alpha))})`;
        ctx.beginPath();
        ctx.moveTo(pa.sx, pa.sy);
        ctx.lineTo(pb.sx, pb.sy);
        ctx.stroke();
      }

      // Synaptic Nodes
      const selectedMemId = selectedMemoryRef.current?.id;
      let highlightedPoint: { sx: number; sy: number } | null = null;

      proj.forEach((p, idx) => {
        const isSelected = Boolean(selectedMemId && p.memoryId === selectedMemId && idx < activeMemories.length);
        if (isSelected) {
          highlightedPoint = { sx: p.sx, sy: p.sy };
        }
        const hasMem = Boolean(p.memoryId && idx < activeMemories.length);
        const r = (isSelected ? 7.5 : hasMem ? 4.2 : 2.3) * dpr;

        if (isSelected || hasMem) {
          ctx.save();
          ctx.shadowColor = '#00ff88';
          ctx.shadowBlur = (isSelected ? 22 : 10) * dpr;
          ctx.fillStyle = isSelected ? '#ffffff' : '#4ade80';
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = `rgba(74, 222, 128, ${0.4 + (p.depth + 0.4) * 0.4})`;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      // Selected Memory Callout Pointer (Screen 4)
      if (selectedMemoryRef.current) {
        const target = highlightedPoint || { sx: width * 0.48, sy: height * 0.36 };
        const boxW = 128 * dpr;
        const boxH = 26 * dpr;
        const boxX = Math.min(width - boxW - 12 * dpr, target.sx + 16 * dpr);
        const boxY = Math.max(18 * dpr, target.sy - 54 * dpr);

        ctx.strokeStyle = '#6ee7b7';
        ctx.lineWidth = 1.4 * dpr;
        ctx.beginPath();
        ctx.moveTo(target.sx, target.sy);
        ctx.lineTo(boxX + 18 * dpr, boxY + boxH);
        ctx.stroke();

        ctx.fillStyle = 'rgba(3, 22, 12, 0.9)';
        ctx.strokeStyle = '#00ff88';
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 8 * dpr);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = `600 ${11 * dpr}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          lang === 'bn' ? 'নির্বাচিত মেমোরি' : 'Selected Memory',
          boxX + boxW / 2,
          boxY + boxH / 2
        );
      }

      if (!reduceMotion) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [constellation, lang]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    let closestId: string | null = null;
    let bestDist = 34;
    for (const pt of projectedRef.current) {
      if (!pt.memoryId) continue;
      const dist = Math.hypot(pt.sx - clickX, pt.sy - clickY);
      if (dist < bestDist) {
        bestDist = dist;
        closestId = pt.memoryId;
      }
    }

    if (closestId) {
      playSoundFx('select', soundEnabled);
      setSelectedId(closestId);
    } else if (!selectedId && filteredMemories.length > 0) {
      playSoundFx('select', soundEnabled);
      setSelectedId(filteredMemories[0].id);
    }
  };

  return (
    <section className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#10b981]/55 bg-[#020805] p-4 shadow-[0_0_45px_rgba(16,185,129,0.18)] sm:p-5">
      {/* Top Bar: Matches Screen 3 (Search) or Screen 4 (Memory Detail + Trash) */}
      <div className="relative z-10 flex items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => {
            playSoundFx('select', soundEnabled);
            if (selectedMemory) {
              setSelectedId(null);
            } else {
              onBack();
            }
          }}
          aria-label="Back"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#10b981]/40 bg-[#04140c] text-[#6ee7b7] hover:border-[#00ff88] hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>

        {selectedMemory ? (
          <>
            <h2 className="text-sm font-semibold tracking-wide text-white sm:text-base">
              {lang === 'bn' ? 'মেমোরি ডিটেইল' : 'Memory Detail'}
            </h2>
            <button
              type="button"
              onClick={() => {
                playSoundFx('select', soundEnabled);
                const idToDelete = selectedMemory.id;
                setSelectedId(null);
                onDeleteMemory(idToDelete);
              }}
              aria-label="Delete memory"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#10b981]/35 bg-[#04140c] text-slate-300 hover:border-[#ef4444]/60 hover:text-[#ef4444]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </>
        ) : (
          <>
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-[#10b981]/50 bg-[#04140c]/95 px-3.5 py-1.5 focus-within:border-[#00ff88]">
              <Search className="h-4 w-4 shrink-0 text-[#6ee7b7]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={lang === 'bn' ? 'মেমোরি খুঁজুন...' : 'Search memories...'}
                className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder:text-slate-400 focus:outline-none sm:text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowAddNote((p) => !p)}
              title={lang === 'bn' ? 'নতুন মেমোরি যোগ করুন' : 'Add memory note'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#10b981]/50 bg-[#042012] text-[#4ade80] hover:border-[#00ff88]"
            >
              <Plus className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {showAddNote && !selectedMemory && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newNote.trim()) return;
            playSoundFx('signalUp', soundEnabled);
            onAddMemory(newNote.trim());
            setNewNote('');
            setShowAddNote(false);
          }}
          className="relative z-10 mt-3 flex items-center gap-2 rounded-xl border border-[#10b981]/40 bg-[#04160d] p-2"
        >
          <input
            type="text"
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            placeholder={lang === 'bn' ? 'ট্রেডিং নোট সেভ করুন...' : 'Save a trading memory note...'}
            className="min-w-0 flex-1 bg-transparent px-2 text-xs text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-lg bg-[#10b981] px-3 py-1 text-xs font-bold text-[#02120a]"
          >
            {lang === 'bn' ? 'সেভ' : 'Save'}
          </button>
        </form>
      )}

      {/* Interactive Brain Constellation Canvas */}
      <div className="relative mt-2 min-h-[290px] flex-1">
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          className="h-[300px] w-full cursor-pointer sm:h-[330px]"
          aria-label="Interactive Neural Memory Network"
        />

        {/* + / - Zoom Controls on Right (Screen 3) */}
        {!selectedMemory && (
          <div className="absolute right-1 bottom-4 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
              aria-label="Zoom in"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#10b981]/50 bg-[#04160d]/90 text-white hover:border-[#00ff88]"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
              aria-label="Zoom out"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#10b981]/50 bg-[#04160d]/90 text-white hover:border-[#00ff88]"
            >
              <Minus className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Bottom Area: Memory List Pills OR Selected Memory Detail Sheet (Screen 4) */}
      {selectedMemory ? (
        <div className="relative z-10 rounded-2xl border border-[#10b981]/55 bg-[#03160c]/95 p-4 shadow-[0_0_24px_rgba(0,255,136,0.16)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#4ade80]">
              <Brain className="h-4 w-4" />
              <span>{lang === 'bn' ? 'এই মেমোরি:' : 'This Memory:'}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                playSoundFx('orb', soundEnabled);
                onAskAboutMemory(
                  lang === 'bn' ? selectedMemory.text : selectedMemory.textEn || selectedMemory.text
                );
                onBack();
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#10b981]/50 bg-[#062918] px-2.5 py-1 text-[11px] font-semibold text-[#6ee7b7] hover:border-[#00ff88]"
            >
              <MessageSquare className="h-3 w-3" />
              <span>{lang === 'bn' ? 'লাইভ জিজ্ঞাসা' : 'Ask Live'}</span>
            </button>
          </div>

          <p className="mt-2.5 text-sm leading-relaxed font-medium text-white">
            {lang === 'bn' ? selectedMemory.text : selectedMemory.textEn || selectedMemory.text}
          </p>

          <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
            <Clock className="h-3.5 w-3.5 text-[#34d399]" />
            <span className="font-mono-tabular">{formatDateTime(selectedMemory.createdAt)}</span>
          </div>
        </div>
      ) : (
        <div className="relative z-10 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>
              {lang === 'bn' ? 'ট্যাপ করে মেমোরি দেখুন' : 'Tap any node or card to inspect'}
            </span>
            <span className="font-mono-tabular text-[#6ee7b7]">{filteredMemories.length}</span>
          </div>
          <div className="max-h-28 space-y-1.5 overflow-y-auto pr-0.5">
            {filteredMemories.length === 0 ? (
              <p className="rounded-xl border border-[#10b981]/25 bg-[#03120a] px-3 py-3 text-center text-xs text-slate-400">
                {lang === 'bn' ? 'কোনো মেমোরি পাওয়া যায়নি।' : 'No matching memories found.'}
              </p>
            ) : (
              filteredMemories.slice(0, 5).map((mem) => (
                <button
                  key={mem.id}
                  type="button"
                  onClick={() => {
                    playSoundFx('select', soundEnabled);
                    setSelectedId(mem.id);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#10b981]/30 bg-[#03130b]/90 px-3 py-2 text-left text-xs text-slate-200 transition-colors hover:border-[#00ff88]/70 hover:bg-[#052113]"
                >
                  <span className="truncate">
                    {lang === 'bn' ? mem.text : mem.textEn || mem.text}
                  </span>
                  <span className="shrink-0 font-mono-tabular text-[10px] text-[#6ee7b7]">
                    {mem.category.toUpperCase()}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
};
