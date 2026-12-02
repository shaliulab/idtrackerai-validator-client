// FrameWithSquare.js

import React, { useRef, useEffect, useState, useMemo, useImperativeHandle } from 'react';
import { useTouchGestures, COARSE_QUERY } from './gestures';
import { useMediaQuery } from './layout';

import {
  SQUARE_HEIGHT,
  SQUARE_WIDTH,
  TEXT_SIZE,
  TEXT_FAMILY,
  LABEL_FIELD,
  LABEL_FIELD_CANDIDATES,
} from './constants';

export const SKELETON = [
  ["head", "thorax"],
  ["thorax", "abdomen"],
  ["thorax", "fLL"],
  ["thorax", "mLL"],
  ["thorax", "rLL"],
  ["thorax", "fRL"],
  ["thorax", "mRL"],
  ["thorax", "rRL"],
  ["thorax", "lW"],
  ["thorax", "rW"],
  // Note: proboscis is drawn as a special triangle, not connected by line
];

const INSET_NATIVE_SIZE = 200;
const INSET_DISPLAY_SIZE = 250;
const INSET_BORDER_COLOR = '#ffffff';
const INSET_BORDER_WIDTH = 4;
const INSET_LABEL_SIZE = 16;

function generateColorPalette(numColors) {
  const colors = [];
  const n = Math.max(1, numColors);
  for (let i = 0; i < n; i++) {
    const hue = Math.floor((i / n) * 360);
    colors.push(`hsl(${hue}, 100%, 50%)`);
  }
  return colors;
}

// Colour lookup that tolerates a missing or zero identity and a zero animal
// count (which would otherwise produce `colors[NaN]` -> undefined -> black).
function colorFor(colors, identity) {
  const idx = parseInt(identity, 10);
  if (!Number.isFinite(idx) || colors.length === 0) return '#000000';
  return colors[((idx % colors.length) + colors.length) % colors.length];
}

// Keep labels short: long floats (area, t) would otherwise smear across the
// frame and overlap neighbouring animals.
function formatLabel(value) {
  if (value == null) return '';
  if (typeof value === 'number' && !Number.isInteger(value)) {
    return value.toFixed(1);
  }
  return String(value);
}

// Scroll distance (px) that moves the viewer by one step: one mouse-wheel notch.
const WHEEL_NOTCH_PX = 100;
// touch: a horizontal swipe of this many px steps one wheel notch (playback framerate frames)
const SWIPE_STEP_PX = 24;
const MAX_ZOOM = 8;

const FrameWithSquare = React.forwardRef(
  (
    {
      imageURL,
      trackingData,
      videoFrameRate,
      contoursData,
      roiOverlays,
      frameNumber,
      setFrameNumber,
      isPlaying = false,
      setIsPlaying,
      number_of_animals,
      poseData,
      displayWidth = 1000,
      displayHeight = 1000,
      nativeSize,
      onNativeSize,
      showPose,
      labelField = LABEL_FIELD,
      colorByLabel = false,
      magnifier = true,          // the lens under the pointer (or the finger held on the frame)
      onFrameClick,
    },
    ref,
  ) => {
    const canvasRef = useRef(null);
    const imgRef = useRef(null);
    const isPlayingRef = useRef(isPlaying);
    isPlayingRef.current = isPlaying;
    const wheelAccumRef = useRef(0);
    const [hoverPos, setHoverPos] = useState(null);
    // touch zoom of the frame: CSS transform of the canvas (scale s, then translate tx / ty in display px)
    const [zoom, setZoom] = useState({ s: 1, tx: 0, ty: 0 });
    const coarse = useMediaQuery(COARSE_QUERY);
    const swipeRef = useRef(0);

    // Click log. Nothing renders from it, so a ref is the right container:
    // as state it was being mutated in place and returned by identity, which
    // React treats as "no change" and skips the re-render anyway.
    const clickPairsRef = useRef([]);

    // Expose the log (and the canvas) to the parent through the forwarded ref
    // instead of leaving it unused.
    useImperativeHandle(ref, () => ({
      canvas: canvasRef.current,
      getClickPairs: () => clickPairsRef.current,
      clearClickPairs: () => { clickPairsRef.current = []; },
    }), []);

    const sx = nativeSize ? displayWidth / nativeSize.width : 1;
    const sy = nativeSize ? displayHeight / nativeSize.height : 1;

    const handleClick = (event) => {
      // currentTarget, not target: the click lands on the <canvas>, and using
      // target would break if another element is ever layered over it.
      const rect = event.currentTarget.getBoundingClientRect();
      // rect is the zoomed canvas on a touch screen: back to display px
      const xDisp = (event.clientX - rect.left) * (displayWidth / rect.width);
      const yDisp = (event.clientY - rect.top) * (displayHeight / rect.height);
      // Native frame coordinates of the click (used by the Validation CSV card).
      onFrameClick?.({ x: Math.round(xDisp / sx), y: Math.round(yDisp / sy), nonce: Date.now() });

      trackingData.forEach((animal) => {
        const ax = animal.x * sx;
        const ay = animal.y * sy;
        if (
          xDisp >= ax - SQUARE_WIDTH / 2 &&
          xDisp <= ax + SQUARE_WIDTH / 2 &&
          yDisp >= ay - SQUARE_HEIGHT / 2 &&
          yDisp <= ay + SQUARE_HEIGHT / 2
        ) {
          const entry = {
            timestamp: Date.now(),
            frameNumber,
            x: xDisp,
            y: yDisp,
            x_native: animal.x,
            y_native: animal.y,
            identity: animal.identity,
            fragment: animal.fragment,
          };

          const pairs = clickPairsRef.current;
          const last = pairs[pairs.length - 1];
          if (last && last.length === 1) {
            last.push(entry);        // complete the open pair
          } else {
            pairs.push([entry]);     // start a new one
          }
        }
      });
    };

    const handleMouseMove = (event) => {
      const rect = event.currentTarget.getBoundingClientRect();
      setHoverPos({
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
    };
    const handleMouseLeave = () => setHoverPos(null);

    // ── touch: pinch / drag zoom, swipe scrubs frames, long press shows the magnifier, double tap zooms ──
    const clampZoom = (z) => {
      const s = Math.min(Math.max(z.s, 1), MAX_ZOOM);
      if (s === 1) return { s: 1, tx: 0, ty: 0 };
      return {
        s,
        tx: Math.min(0, Math.max(displayWidth * (1 - s), z.tx)),
        ty: Math.min(0, Math.max(displayHeight * (1 - s), z.ty)),
      };
    };
    const toDisplay = (p) => {
      const rect = canvasRef.current.getBoundingClientRect();
      return { x: (p.x - rect.left) * (displayWidth / rect.width), y: (p.y - rect.top) * (displayHeight / rect.height) };
    };
    const zoomAt = (factor, p, dx = 0, dy = 0) => setZoom((z) => {
      const box = canvasRef.current?.parentElement?.getBoundingClientRect();
      if (!box) return z;
      const px = p.x - box.left, py = p.y - box.top;       // point in the (unzoomed) wrapper
      const s = Math.min(Math.max(z.s * factor, 1), MAX_ZOOM);
      return clampZoom({ s, tx: px - (px - z.tx) * (s / z.s) + dx, ty: py - (py - z.ty) * (s / z.s) + dy });
    });
    const gestures = useTouchGestures({
      onPanStart: () => { swipeRef.current = 0; if (isPlayingRef.current) setIsPlaying?.(false); },
      onPan: ({ dx, dy }) => {
        if (zoom.s > 1) { setZoom((z) => clampZoom({ ...z, tx: z.tx + dx, ty: z.ty + dy })); return; }
        // swipe left = forward in time, as dragging a film strip
        swipeRef.current -= dx;
        const steps = Math.trunc(swipeRef.current / SWIPE_STEP_PX);
        if (!steps) return;
        swipeRef.current -= steps * SWIPE_STEP_PX;
        const step = videoFrameRate || 1;
        setFrameNumber((prev) => Math.max(0, prev + steps * step));
      },
      onPinch: ({ scale, x, y, dx, dy }) => zoomAt(scale, { x, y }, dx, dy),
      onDoubleTap: (p) => (zoom.s > 1 ? setZoom({ s: 1, tx: 0, ty: 0 }) : zoomAt(2.5, p)),
      onLongPress: (p) => setHoverPos(toDisplay(p)),
      onLongMove: (p) => setHoverPos(toDisplay(p)),
      onLongEnd: () => setHoverPos(null),
    });
    useEffect(() => { setZoom((z) => clampZoom(z)); }, [displayWidth, displayHeight]);   // eslint-disable-line react-hooks/exhaustive-deps
    // backing store: sharp on high-density / zoomed touch screens, 1:1 with a mouse (as before)
    const backing = coarse || zoom.s > 1
      ? Math.max(1, Math.min((window.devicePixelRatio || 1) * 2 ** Math.ceil(Math.log2(zoom.s)), 4096 / Math.max(displayWidth, 1)))
      : 1;

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      // Trackpads send many small deltas, mouse wheels ~100 px per notch: step
      // once per notch-worth of scrolling, not once per event.
      const handleWheel = (e) => {
        e.preventDefault();
        if (isPlayingRef.current) setIsPlaying?.(false);   // scrubbing pauses playback
        const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
        wheelAccumRef.current += px;
        const notches = Math.trunc(wheelAccumRef.current / WHEEL_NOTCH_PX);
        if (!notches) return;
        wheelAccumRef.current -= notches * WHEEL_NOTCH_PX;
        const step = videoFrameRate || 1;
        setFrameNumber((prev) => Math.max(0, prev + notches * step));
      };

      canvas.addEventListener('wheel', handleWheel, { passive: false });
      return () => canvas.removeEventListener('wheel', handleWheel);
    }, [videoFrameRate, setFrameNumber, setIsPlaying]);

    // Middle click toggles play / pause (left click selects animals).
    const handleMouseDown = (e) => {
      if (e.button !== 1 || !setIsPlaying) return;
      e.preventDefault();               // no autoscroll cursor
      setIsPlaying((playing) => !playing);
    };

    useEffect(() => {
      const canvas = canvasRef.current;
      const img = imgRef.current;
      if (!canvas || !img || !imageURL) return;

      const context = canvas.getContext('2d');
      const colors = generateColorPalette(number_of_animals);

      // Draws one animal's skeleton and keypoints through a coordinate
      // transform, so the main view and the magnifier share this code instead
      // of keeping two copies in sync.
      const drawPose = (animalPose, color, toDisplay, visible, sizes) => {
        for (const [partA, partB] of SKELETON) {
          const bpA = animalPose[partA];
          const bpB = animalPose[partB];
          if (!bpA || !bpB) continue;
          if (bpA[0] == null || bpA[1] == null || bpB[0] == null || bpB[1] == null) continue;
          if (!visible(bpA[0], bpA[1]) || !visible(bpB[0], bpB[1])) continue;

          const [dx1, dy1] = toDisplay(bpA[0], bpA[1]);
          const [dx2, dy2] = toDisplay(bpB[0], bpB[1]);

          context.beginPath();
          context.moveTo(dx1, dy1);
          context.lineTo(dx2, dy2);
          context.lineWidth = 2;
          context.globalAlpha = 0.7;
          context.strokeStyle = color;
          context.stroke();
        }

        for (const [bpName, coords] of Object.entries(animalPose)) {
          if (!coords || coords[0] == null || coords[1] == null) continue;
          if (!visible(coords[0], coords[1])) continue;

          const [dx, dy] = toDisplay(coords[0], coords[1]);

          context.fillStyle = color;
          context.globalAlpha = 0.8;
          context.strokeStyle = 'white';
          context.lineWidth = 1;

          if (bpName === 'proboscis') {
            const s = sizes.triangle;
            context.beginPath();
            context.moveTo(dx, dy - s);          // apex
            context.lineTo(dx - s, dy + s);
            context.lineTo(dx + s, dy + s);
            context.closePath();
            context.fill();
            context.stroke();
          } else {
            context.beginPath();
            context.arc(dx, dy, sizes.radius, 0, 2 * Math.PI);
            context.fill();
            context.stroke();
          }
        }
      };

      const draw = () => {
        // Scale from the image actually drawn, never from a size measured on an
        // earlier frame: after an experiment switch the resolution may differ, and
        // a stale size projects the tracking labels to the wrong place.
        const native = { width: img.naturalWidth, height: img.naturalHeight };
        const sx = displayWidth / native.width;
        const sy = displayHeight / native.height;
        const identityColor = (identity) =>
          identity != null && identity !== 0 ? colorFor(colors, identity) : '#000000';
        // "Colour by label": the displayed field picks the colour instead of
        // identity (e.g. local_identity while identities are still 0). Same
        // palette, 0 / missing still black; floats go by their rounded value.
        const byLabel = colorByLabel && labelField !== 'identity';
        const animalColor = (animal) => {
          if (!byLabel) return identityColor(animal.identity);
          const v = animal?.[labelField];
          return identityColor(typeof v === 'number' ? Math.round(v) : v);
        };
        const animalText = (animal) =>
          formatLabel(byLabel ? animal?.[labelField] : animal.identity);
        if (native.width !== nativeSize?.width || native.height !== nativeSize?.height) {
          onNativeSize?.(native);
        }

        canvas.width = Math.round(displayWidth * backing);
        canvas.height = Math.round(displayHeight * backing);
        context.setTransform(backing, 0, 0, backing, 0, 0);

        context.clearRect(0, 0, displayWidth, displayHeight);
        context.drawImage(img, 0, 0, displayWidth, displayHeight);

        // Tracking labels. Colour follows identity regardless of which field
        // is displayed (an animal keeps its colour when the label switches to
        // area or fragment), unless "Colour by label" is ticked.
        context.font = `${TEXT_SIZE}px ${TEXT_FAMILY}`;
        trackingData.forEach((animal) => {
          context.fillStyle = animalColor(animal);
          const v = animal?.[labelField] ?? animal?.identity ?? '';
          context.fillText(formatLabel(v), animal.x * sx, animal.y * sy);
        });

        // ===== POSE RENDERING =====
        if (showPose && poseData) {
          for (const identityKey of Object.keys(poseData)) {
            const animalPose = poseData[identityKey];
            if (!animalPose) continue;
            drawPose(
              animalPose,
              colorFor(colors, identityKey),
              (x, y) => [x * sx, y * sy],
              () => true,
              { triangle: 6, radius: 4 },
            );
          }
          context.globalAlpha = 1.0;
        }

        // ROIs of the idtrackerai settings ("ROIs & segmentation" card): dashed when
        // the ROI removes its area from the mask, numbered when a source has several
        if (roiOverlays?.length) {
          context.save();
          context.lineWidth = 2;
          context.font = `bold ${TEXT_SIZE}px ${TEXT_FAMILY}`;
          roiOverlays.forEach(({ color, rois }) => {
            rois.forEach((roi, i) => {
              if (!roi.vertices.length) return;
              context.beginPath();
              roi.vertices.forEach(([x, y], idx) => {
                if (idx === 0) context.moveTo(x * sx, y * sy);
                else context.lineTo(x * sx, y * sy);
              });
              context.closePath();
              context.setLineDash(roi.sign === '-' ? [8, 6] : []);
              context.strokeStyle = color;
              context.stroke();
              if (rois.length > 1) {
                const n = roi.vertices.length;
                const cx = roi.vertices.reduce((a, v) => a + v[0], 0) / n;
                const cy = roi.vertices.reduce((a, v) => a + v[1], 0) / n;
                context.fillStyle = color;
                context.fillText(String(i + 1), cx * sx - TEXT_SIZE / 4, cy * sy + TEXT_SIZE / 3);
              }
            });
          });
          context.restore();
        }

        // Contours (segmentation preview)
        if (contoursData?.length) {
          const contour_color = 'hsla(120, 100%, 50%, 0.25)';
          context.save();
          context.strokeStyle = 'hsl(120, 100%, 40%)';
          context.lineWidth = 1;
          contoursData.forEach((contour) => {
            context.beginPath();
            contour.forEach((point, idx) => {
              const rawX = Array.isArray(point[0]) ? point[0][0] : point[0];
              const rawY = Array.isArray(point[0]) ? point[0][1] : point[1];
              const x = rawX * sx;
              const y = rawY * sy;
              if (idx === 0) context.moveTo(x, y);
              else context.lineTo(x, y);
            });
            context.closePath();
            context.fillStyle = contour_color;
            context.fill();
            context.stroke();
          });
          context.restore();
        }

        // --- MAGNIFIER OVERLAY ---
        if (magnifier && hoverPos && img.naturalWidth > 0) {
          const nx = hoverPos.x / sx;
          const ny = hoverPos.y / sy;

          // Clamp the sampled region to the image. Math.max(0, …) second so a
          // frame narrower than the inset still yields a non-negative origin.
          const half = INSET_NATIVE_SIZE / 2;
          const srcX = Math.max(0, Math.min(nx - half, native.width - INSET_NATIVE_SIZE));
          const srcY = Math.max(0, Math.min(ny - half, native.height - INSET_NATIVE_SIZE));

          const halfDisp = INSET_DISPLAY_SIZE / 2;
          const dstX = Math.max(0, Math.min(hoverPos.x - halfDisp, displayWidth - INSET_DISPLAY_SIZE));
          const dstY = Math.max(0, Math.min(hoverPos.y - halfDisp, displayHeight - INSET_DISPLAY_SIZE));

          context.imageSmoothingEnabled = false;
          context.drawImage(
            img,
            srcX, srcY, INSET_NATIVE_SIZE, INSET_NATIVE_SIZE,
            dstX, dstY, INSET_DISPLAY_SIZE, INSET_DISPLAY_SIZE,
          );
          context.imageSmoothingEnabled = true;

          // ===== POSE INSIDE THE MAGNIFIER =====
          if (showPose && poseData) {
            const zoom = INSET_DISPLAY_SIZE / INSET_NATIVE_SIZE;
            const toDisplay = (x, y) => [dstX + (x - srcX) * zoom, dstY + (y - srcY) * zoom];
            const visible = (x, y) =>
              x >= srcX && x < srcX + INSET_NATIVE_SIZE &&
              y >= srcY && y < srcY + INSET_NATIVE_SIZE;

            for (const identityKey of Object.keys(poseData)) {
              const animalPose = poseData[identityKey];
              if (!animalPose) continue;
              drawPose(
                animalPose,
                colorFor(colors, identityKey),
                toDisplay,
                visible,
                { triangle: 4, radius: 2.5 },
              );
            }
            context.globalAlpha = 1.0;
          }

          // The fly closest to the cursor, among those inside the inset, names
          // the inset: its identity colour on the border, its number in the corner.
          let centerFly = null;
          let bestDist = Infinity;
          trackingData.forEach((animal) => {
            if (animal.x < srcX || animal.x >= srcX + INSET_NATIVE_SIZE ||
                animal.y < srcY || animal.y >= srcY + INSET_NATIVE_SIZE) return;
            const d = (animal.x - nx) ** 2 + (animal.y - ny) ** 2;
            if (d < bestDist) { bestDist = d; centerFly = animal; }
          });
          const borderColor = centerFly ? animalColor(centerFly) : INSET_BORDER_COLOR;

          // Border (inside the inset, so it is not clipped at the canvas edge)
          context.strokeStyle = borderColor;
          context.lineWidth = INSET_BORDER_WIDTH;
          const b = INSET_BORDER_WIDTH / 2;
          context.strokeRect(dstX + b, dstY + b, INSET_DISPLAY_SIZE - 2 * b, INSET_DISPLAY_SIZE - 2 * b);

          if (centerFly) {
            const text = animalText(centerFly);
            context.font = `bold ${INSET_LABEL_SIZE}px ${TEXT_FAMILY}`;
            context.textBaseline = 'top';
            const pad = 4;
            const w = context.measureText(text).width + 2 * pad;
            const h = INSET_LABEL_SIZE + 2 * pad;
            context.fillStyle = borderColor;
            context.fillRect(dstX, dstY, w, h);
            // White with a dark outline: legible on every hue of the palette.
            context.lineWidth = 3;
            context.lineJoin = 'round';
            context.strokeStyle = 'rgba(0, 0, 0, 0.8)';
            context.strokeText(text, dstX + pad, dstY + pad + 1);
            context.fillStyle = '#ffffff';
            context.fillText(text, dstX + pad, dstY + pad + 1);
            context.textBaseline = 'alphabetic';
          }

          // Crosshair
          context.strokeStyle = INSET_BORDER_COLOR;
          context.lineWidth = 1;
          context.beginPath();
          context.moveTo(hoverPos.x - 6, hoverPos.y);
          context.lineTo(hoverPos.x + 6, hoverPos.y);
          context.moveTo(hoverPos.x, hoverPos.y - 6);
          context.lineTo(hoverPos.x, hoverPos.y + 6);
          context.stroke();
        }
      };

      if (img.src === imageURL && img.complete && img.naturalWidth > 0) {
        draw();
      } else {
        img.onload = draw;
        img.onerror = () => {};       // a revoked blob URL should not throw
        img.src = imageURL;
      }

      return () => { img.onload = null; img.onerror = null; };
    }, [
      imageURL,
      trackingData,
      contoursData,
      roiOverlays,
      poseData,
      number_of_animals,
      displayWidth,
      displayHeight,
      frameNumber,
      hoverPos,
      backing,
      nativeSize,
      onNativeSize,
      showPose,
      labelField,
      colorByLabel,
      magnifier,
    ]);

    return (
      <div style={{ width: displayWidth, position: 'relative', overflow: coarse ? 'hidden' : undefined }}>
        <canvas
          ref={canvasRef}
          onClick={handleClick}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          {...gestures}
          style={{
            width: displayWidth, height: displayHeight, display: 'block',
            // not zoomed: the page still scrolls up / down over the frame, sideways swipes step frames
            ...(coarse ? { touchAction: zoom.s > 1 ? 'none' : 'pan-y', WebkitTouchCallout: 'none', userSelect: 'none' } : {}),
            ...(zoom.s > 1 ? { transform: `translate(${zoom.tx}px, ${zoom.ty}px) scale(${zoom.s})`, transformOrigin: '0 0' } : {}),
          }}
        />
        {zoom.s > 1 && (
          <button className="frame-zoom-reset" onClick={() => setZoom({ s: 1, tx: 0, ty: 0 })} title="Back to the whole frame (double tap)">
            {zoom.s.toFixed(1)}× ✕
          </button>
        )}
        <img ref={imgRef} style={{ display: 'none' }} alt="" />
      </div>
    );
  },
);

FrameWithSquare.displayName = 'FrameWithSquare';

// What is drawn over the frame: pose skeletons, the field labelling each animal and the magnifying glass.
export function FrameDisplayOptions({
  trackingData, showPose, setShowPose, labelField, setLabelField, colorByLabel, setColorByLabel,
  magnifier, setMagnifier,
}) {
  // Which fields the current tracking rows actually carry. Derived from the
  // data rather than hard-coded, so a backend that stops sending `fragment`
  // does not leave a dead option in the menu.
  const labelOptions = useMemo(() => {
    const row = trackingData?.[0];
    if (!row) return [labelField];
    const present = LABEL_FIELD_CANDIDATES.filter((f) => f in row);
    // Always offer whatever is currently selected, even if this frame's rows
    // happen not to include it.
    return present.includes(labelField) ? present : [labelField, ...present];
  }, [trackingData, labelField]);

  return (
    <>
      <label className="field check">
        <input
          type="checkbox"
          checked={showPose}
          onChange={(e) => setShowPose(e.target.checked)}
        />
        Show pose
      </label>
      <label className="field" title="Which field to draw next to each animal">
        Label
        <select value={labelField} onChange={(e) => setLabelField(e.target.value)}>
          {labelOptions.map((f) => (
            <option key={f} value={f}>{f}</option>
          ))}
        </select>
      </label>
      {setColorByLabel && (
        <label
          className="field check"
          title={labelField === 'identity'
            ? 'Choose a Label other than identity to colour by it'
            : `Colour each animal by its ${labelField} instead of its identity (0 stays black)`}
        >
          <input
            type="checkbox"
            checked={!!colorByLabel}
            disabled={labelField === 'identity'}
            onChange={(e) => setColorByLabel(e.target.checked)}
          />
          Colour by label
        </label>
      )}
      {setMagnifier && (
        <label
          className="field check"
          data-viewer-option="magnifier"
          title="Zoomed lens over the frame under the pointer (on a touch screen: where the finger is held)"
        >
          <input
            type="checkbox"
            checked={magnifier}
            onChange={(e) => setMagnifier(e.target.checked)}
          />
          Magnifying glass
        </label>
      )}
    </>
  );
}

export default FrameWithSquare;