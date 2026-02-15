"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";

interface MaskPainterProps {
  imageSrc: string;
  maxDisplayWidth?: number;
  onMaskChange: (dataUrl: string) => void;
}

interface Size {
  width: number;
  height: number;
}

function getPoint(
  event: PointerEvent<HTMLCanvasElement>,
  canvas: HTMLCanvasElement,
): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
  };
}

export function MaskPainter({
  imageSrc,
  maxDisplayWidth = 700,
  onMaskChange,
}: MaskPainterProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const previousPointRef = useRef<{ x: number; y: number } | null>(null);

  const [imageSize, setImageSize] = useState<Size>({ width: 512, height: 512 });
  const [brushSize, setBrushSize] = useState(22);
  const [mode, setMode] = useState<"paint" | "erase">("paint");

  const displaySize = useMemo(() => {
    const scale = Math.min(1, maxDisplayWidth / imageSize.width);
    return {
      width: Math.round(imageSize.width * scale),
      height: Math.round(imageSize.height * scale),
    };
  }, [imageSize.height, imageSize.width, maxDisplayWidth]);

  useEffect(() => {
    let canceled = false;
    const img = new Image();
    img.onload = () => {
      if (canceled) {
        return;
      }

      const width = img.naturalWidth || 512;
      const height = img.naturalHeight || 512;
      setImageSize({ width, height });

      const canvas = canvasRef.current;
      if (!canvas) {
        return;
      }

      canvas.width = width;
      canvas.height = height;

      const context = canvas.getContext("2d");
      if (!context) {
        return;
      }

      context.clearRect(0, 0, width, height);
      onMaskChange(canvas.toDataURL("image/png"));
    };

    img.src = imageSrc;

    return () => {
      canceled = true;
    };
  }, [imageSrc, onMaskChange]);

  const paint = (point: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    context.lineCap = "round";
    context.lineJoin = "round";
    context.lineWidth = brushSize;

    if (mode === "erase") {
      context.globalCompositeOperation = "destination-out";
      context.strokeStyle = "rgba(0,0,0,1)";
    } else {
      context.globalCompositeOperation = "source-over";
      context.strokeStyle = "rgba(255,255,255,1)";
    }

    const previous = previousPointRef.current;
    if (!previous) {
      context.beginPath();
      context.arc(point.x, point.y, brushSize / 2, 0, Math.PI * 2);
      context.fillStyle = mode === "erase" ? "rgba(0,0,0,1)" : "rgba(255,255,255,1)";
      context.fill();
      previousPointRef.current = point;
      return;
    }

    context.beginPath();
    context.moveTo(previous.x, previous.y);
    context.lineTo(point.x, point.y);
    context.stroke();
    previousPointRef.current = point;
  };

  const commitMask = () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    onMaskChange(canvas.toDataURL("image/png"));
  };

  const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    canvas.setPointerCapture(event.pointerId);
    isDrawingRef.current = true;
    const point = getPoint(event, canvas);
    previousPointRef.current = null;
    paint(point);
  };

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    paint(getPoint(event, canvas));
  };

  const handlePointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.releasePointerCapture(event.pointerId);
    }

    isDrawingRef.current = false;
    previousPointRef.current = null;
    commitMask();
  };

  const clearMask = () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    context.clearRect(0, 0, canvas.width, canvas.height);
    commitMask();
  };

  return (
    <div className="space-y-3 rounded-2xl border border-white/20 bg-black/20 p-4">
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={`rounded-xl px-3 py-1 text-sm ${
            mode === "paint" ? "bg-fuchsia-400 text-fuchsia-950" : "bg-white/10"
          }`}
          onClick={() => setMode("paint")}
        >
          Paint Mask
        </button>
        <button
          type="button"
          className={`rounded-xl px-3 py-1 text-sm ${
            mode === "erase" ? "bg-fuchsia-400 text-fuchsia-950" : "bg-white/10"
          }`}
          onClick={() => setMode("erase")}
        >
          Erase
        </button>
        <button
          type="button"
          className="rounded-xl bg-white/10 px-3 py-1 text-sm"
          onClick={clearMask}
        >
          Clear
        </button>
      </div>

      <label className="block text-xs font-semibold uppercase tracking-[0.16em] text-fuchsia-200/80">
        Brush Size ({brushSize}px)
      </label>
      <input
        type="range"
        min={4}
        max={80}
        value={brushSize}
        onChange={(event) => setBrushSize(Number(event.target.value))}
        className="w-full"
      />

      <div
        className="relative overflow-hidden rounded-xl border border-white/25"
        style={{ width: displaySize.width, height: displaySize.height }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageSrc}
          alt="Spritesheet to mask"
          className="absolute inset-0 h-full w-full object-contain"
        />
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full touch-none cursor-crosshair"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
      </div>
    </div>
  );
}
