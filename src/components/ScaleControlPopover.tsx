import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  UI_SCALE_DEFAULT,
  UI_SCALE_MAX,
  UI_SCALE_MIN,
  UI_SCALE_PRESETS,
  UI_SCALE_STEP
} from '../utils/uiScale';

interface ScaleControlPopoverProps {
  scale: number;
  onChange: (nextScale: number) => void;
}

export default function ScaleControlPopover({
  scale,
  onChange
}: ScaleControlPopoverProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sliderRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  const isCustomScale = scale !== UI_SCALE_DEFAULT;
  const fillPercent = ((scale - UI_SCALE_MIN) / (UI_SCALE_MAX - UI_SCALE_MIN)) * 100;

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) {
            window.setTimeout(() => sliderRef.current?.focus(), 0);
          }
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Interface scale (${scale}%)`}
        title={`Interface Scale (${scale}%)`}
        className={`h-9 rounded-md border inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer shrink-0 shadow-xs ${
          isCustomScale
            ? 'px-2.5 border-[#2563EB]/60 dark:border-[#60A5FA]/60 bg-[#EFF6FF] dark:bg-[#1E2434] text-[#2563EB] dark:text-[#60A5FA]'
            : open
              ? 'w-9 border-[#2563EB] dark:border-[#60A5FA] bg-[#F3F4F6] dark:bg-[#27272A] text-[#141416] dark:text-white'
              : 'w-9 border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#1E1E24] hover:bg-[#F3F4F6] dark:hover:bg-[#27272A] text-[#374151] dark:text-[#E4E4E7]'
        }`}
      >
        <SlidersHorizontal size={14} />
        {isCustomScale && (
          <span className="hidden sm:inline font-mono tabular-nums text-[11px] font-semibold">
            {scale}%
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Interface scale settings"
          className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-lg border border-[#CBD5E1] dark:border-[#32323B] bg-white dark:bg-[#15151A] shadow-[0_14px_34px_rgba(15,23,42,0.16)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.65)] p-4 space-y-3.5 z-50"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-display text-xs font-semibold text-[#141416] dark:text-white">
                Interface Scale
              </div>
              <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                Adjust overall workspace size
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono tabular-nums text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                {scale}%
              </span>
              {isCustomScale && (
                <button
                  type="button"
                  onClick={() => onChange(UI_SCALE_DEFAULT)}
                  aria-label="Reset interface scale to 100%"
                  title="Reset to 100%"
                  className="rounded-md px-2 py-1 border border-[#E2E8F0] dark:border-[#2C2C35] hover:border-[#2563EB] dark:hover:border-[#60A5FA] text-[11px] font-medium text-[#4B5563] dark:text-[#D4D4D8] hover:text-[#141416] dark:hover:text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <RotateCcw size={10} />
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={scale <= UI_SCALE_MIN}
              onClick={() => onChange(scale - UI_SCALE_STEP)}
              aria-label="Decrease interface scale"
              className="w-7 h-7 rounded-md border border-[#E2E8F0] dark:border-[#2C2C35] bg-[#F8FAFC] dark:bg-[#1E1E24] hover:border-[#2563EB] dark:hover:border-[#60A5FA] text-[#374151] dark:text-[#D4D4D8] inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              <Minus size={12} />
            </button>

            <input
              ref={sliderRef}
              type="range"
              min={UI_SCALE_MIN}
              max={UI_SCALE_MAX}
              step={UI_SCALE_STEP}
              value={scale}
              aria-label="Universal interface scale percentage"
              aria-valuetext={`${scale}%`}
              onChange={(e) => onChange(Number(e.target.value))}
              style={{ '--slider-progress': `${fillPercent}%` } as React.CSSProperties}
              className="ui-scale-slider flex-1 min-w-0 cursor-pointer"
            />

            <button
              type="button"
              disabled={scale >= UI_SCALE_MAX}
              onClick={() => onChange(scale + UI_SCALE_STEP)}
              aria-label="Increase interface scale"
              className="w-7 h-7 rounded-md border border-[#E2E8F0] dark:border-[#2C2C35] bg-[#F8FAFC] dark:bg-[#1E1E24] hover:border-[#2563EB] dark:hover:border-[#60A5FA] text-[#374151] dark:text-[#D4D4D8] inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              <Plus size={12} />
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1.5 pt-0.5">
            {UI_SCALE_PRESETS.map((preset) => {
              const isSelected = scale === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChange(preset)}
                  className={`rounded-md py-1 text-[11px] font-mono tabular-nums border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#141416] dark:bg-white border-[#141416] dark:border-white text-white dark:text-[#141416] font-semibold'
                      : 'bg-[#F8FAFC] dark:bg-[#1E1E24] border-[#E2E8F0] dark:border-[#2C2C35] text-[#4B5563] dark:text-[#A1A1AA] hover:border-[#2563EB] dark:hover:border-[#60A5FA] hover:text-[#141416] dark:hover:text-white'
                  }`}
                >
                  {preset}%
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
