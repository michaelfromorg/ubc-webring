import { Maximize2, Minus, Plus } from "lucide-react";
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent,
} from "react";
import {
  focusView,
  layoutNetwork,
  type Orientation,
  type Point,
} from "../lib/network-layout";
import { domain, filterWebsites, type Website } from "../lib/websites";

type Props = {
  sites: Website[];
  query: string;
  onActiveSiteChange: (site: Website | null) => void;
};

type View = Point & { scale: number };

const MIN_SCALE = 0.3;
const MAX_SCALE = 1.8;
// Fitting never shrinks labels below this, even if the canvas overflows.
const MIN_FIT_SCALE = 0.6;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function NetworkGraph({
  sites,
  query,
  onActiveSiteChange,
}: Props) {
  const panRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 });
  const dragRef = useRef<{
    pointerId: number;
    start: Point;
    origin: Point;
  } | null>(null);

  const orientation: Orientation =
    viewport.width > 0 && viewport.width < viewport.height
      ? "portrait"
      : "landscape";
  const layout = useMemo(
    () => layoutNetwork(sites, orientation),
    [sites, orientation],
  );
  const { groups } = layout;
  const placed = groups.flatMap((group) => group.sites);
  const hasQuery = query.trim().length > 0;
  const matchingSites = useMemo(
    () => new Set(filterWebsites(sites, query).map((site) => site.website)),
    [query, sites],
  );
  const matchPoints = useMemo(
    () =>
      hasQuery
        ? layout.groups
            .flatMap((group) => group.sites)
            .filter((item) => matchingSites.has(item.site.website))
            .flatMap((item) => [item.point, item.hub])
        : [],
    [hasQuery, layout, matchingSites],
  );

  useLayoutEffect(() => {
    const element = panRef.current;
    if (!element) return;

    const measure = () =>
      setViewport({ width: element.clientWidth, height: element.clientHeight });
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Re-fit whenever the viewport or layout changes, so the graph starts fully
  // visible on any screen and stays that way across rotation and resizing.
  // Re-fit whenever the viewport, layout or search matches change, so the
  // graph starts fully visible on any screen and matches are always in view.
  const fit = useCallback(() => {
    if (viewport.width > 0) {
      setView(focusView(viewport, layout, matchPoints, MIN_FIT_SCALE));
    }
  }, [viewport, layout, matchPoints]);

  useLayoutEffect(fit, [fit]);


  const zoomBy = (
    factor: number,
    anchor = { x: viewport.width / 2, y: viewport.height / 2 },
  ) => {
    setView((current) => {
      const scale = clamp(current.scale * factor, MIN_SCALE, MAX_SCALE);
      const worldX = (anchor.x - current.x) / current.scale;
      const worldY = (anchor.y - current.y) / current.scale;

      return {
        scale,
        x: anchor.x - worldX * scale,
        y: anchor.y - worldY * scale,
      };
    });
  };

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();

    zoomBy(Math.exp(-event.deltaY * 0.0012), {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest("a, button")) {
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      origin: { x: view.x, y: view.y },
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;

    if (!drag || drag.pointerId !== event.pointerId) return;

    setView((current) => ({
      ...current,
      x: drag.origin.x + event.clientX - drag.start.x,
      y: drag.origin.y + event.clientY - drag.start.y,
    }));
  };

  const endPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  };

  return (
    <div className="network-map">
      <div className="network-toolbar" role="group" aria-label="Graph view controls">
        <button onClick={() => zoomBy(1.2)} aria-label="Zoom in">
          <Plus aria-hidden="true" />
        </button>
        <button onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out">
          <Minus aria-hidden="true" />
        </button>
        <button onClick={fit} aria-label="Reset graph view">
          <Maximize2 aria-hidden="true" />
        </button>
        <output aria-live="polite">{Math.round(view.scale * 100)}%</output>
      </div>
      <div
        className="network-pan"
        ref={panRef}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
      >
        <div
          className="graph-world"
          style={{
            transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`,
          }}
        >
          <div
            className="graph-canvas"
            style={{ width: layout.width, height: layout.height }}
          >
            <svg
              className="graph-edges"
              width={layout.width}
              height={layout.height}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              aria-hidden="true"
            >
              {placed.map((item) => (
                <path
                  className={
                    matchingSites.has(item.site.website)
                      ? "site-edge"
                      : "site-edge is-muted"
                  }
                  key={item.site.website}
                  d={`M ${item.hub.x} ${item.hub.y} L ${item.point.x} ${item.point.y}`}
                />
              ))}
            </svg>
            {groups.map((group) => (
              <div
                className={
                  hasQuery &&
                  !group.sites.some((item) => matchingSites.has(item.site.website))
                    ? "year-hub is-muted"
                    : "year-hub"
                }
                key={group.year}
                style={{ left: group.hub.x, top: group.hub.y }}
              >
                {group.year}
              </div>
            ))}
            {placed.map((item) => {
              const isMatch = matchingSites.has(item.site.website);
              const siteDomain = domain(item.site.website);

              return (
                <a
                  key={item.site.website}
                  href={item.site.website}
                  target="_blank"
                  rel="noreferrer"
                  className={`graph-node ${isMatch ? "is-match" : "is-muted"}`}
                  style={{ left: item.point.x, top: item.point.y }}
                  title={siteDomain}
                  onMouseEnter={() => onActiveSiteChange(item.site)}
                  onMouseLeave={() => onActiveSiteChange(null)}
                  onFocus={() => onActiveSiteChange(item.site)}
                  onBlur={() => onActiveSiteChange(null)}
                  aria-label={`${item.site.name}, class of ${item.site.year}, ${siteDomain}`}
                >
                  {siteDomain}
                </a>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
