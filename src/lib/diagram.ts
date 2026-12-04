import ELK, { type ElkNode } from 'elkjs/lib/elk.bundled.js';
import type { ArchitectureNode, ArchitectureNodeKind, ProjectArchitecture } from './portfolio.js';

export const DESKTOP_DIAGRAM_MAX_WIDTH = 940;
export const MOBILE_DIAGRAM_MAX_WIDTH = 315;

export interface LayoutNode {
  id: string;
  label: string;
  lines: string[];
  detail: string;
  kind: ArchitectureNodeKind;
  planned: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutEdge {
  id: string;
  from: string;
  to: string;
  fromLabel: string;
  toLabel: string;
  label?: string;
  planned: boolean;
  path: string;
  labelX: number;
  labelY: number;
  labelWidth: number;
  labelHeight: number;
}

export interface ComputedDiagramLayout {
  direction: 'LR' | 'TB';
  edgeMode: 'all' | 'focused';
  width: number;
  height: number;
  nodes: LayoutNode[];
  edges: LayoutEdge[];
}

export interface ArchitectureViewData {
  desktop: ComputedDiagramLayout;
  mobile: ComputedDiagramLayout;
  /** Kept for compatibility with tests/callers expecting explicit lr/tb layouts. */
  lr: ComputedDiagramLayout;
  tb: ComputedDiagramLayout;
  nodes: Array<
    ArchitectureNode & {
      planned: boolean;
      incoming: Array<{ from: string; fromLabel: string; label?: string; planned: boolean }>;
      outgoing: Array<{ to: string; toLabel: string; label?: string; planned: boolean }>;
    }
  >;
}

const KIND_LABELS: Record<ArchitectureNodeKind, string> = {
  input: 'Input',
  service: 'Service',
  model: 'Model',
  store: 'Store',
  ui: 'UI',
  external: 'External',
  process: 'Process',
};

export function formatNodeKindLabel(kind: ArchitectureNodeKind): string {
  return KIND_LABELS[kind];
}

const elk = new ELK();

/**
 * Split a node label into 1 or 2 balanced lines for deterministic sizing.
 */
export function splitLabelLines(label: string, maxSingleLineChars = 17): string[] {
  const clean = label.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxSingleLineChars || !clean.includes(' ')) {
    return [clean];
  }

  const words = clean.split(' ');
  if (words.length === 1) return [clean];

  let bestSplit = 1;
  let bestScore = Infinity;
  for (let i = 1; i < words.length; i++) {
    const left = words.slice(0, i).join(' ');
    const right = words.slice(i).join(' ');
    const score = Math.max(left.length, right.length) + Math.abs(left.length - right.length) * 0.25;
    if (score < bestScore) {
      bestScore = score;
      bestSplit = i;
    }
  }

  return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
}

function estimateCharWidthPx(ch: string): number {
  if (ch === ' ') return 3.6;
  if ('iIlj|!.,:;'.includes(ch)) return 4.2;
  if ('mwMW@%&'.includes(ch)) return 10.2;
  if (ch >= 'A' && ch <= 'Z') return 8.4;
  return 7.3;
}

function estimateTextWidthPx(text: string): number {
  let width = 0;
  for (const ch of text) {
    width += estimateCharWidthPx(ch);
  }
  return Math.ceil(width);
}

export function measureNodeBox(node: ArchitectureNode): {
  width: number;
  height: number;
  lines: string[];
} {
  const lines = splitLabelLines(node.label, 18);
  const longestLinePx = Math.max(...lines.map(estimateTextWidthPx));
  const tagWidthPx = node.planned ? 132 : 84;
  const width = Math.max(140, tagWidthPx + 20, longestLinePx + 30);
  const height = 46 + lines.length * 16 + (node.planned ? 6 : 4);
  return { width, height, lines };
}

function buildSvgPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  const [first, ...rest] = points;
  const cmds = [`M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`];
  for (const pt of rest) {
    cmds.push(`L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
  }
  return cmds.join(' ');
}

function edgeLabelDisplayText(label: string | undefined, planned: boolean): string {
  if (planned) {
    return label ? `${label} · planned` : 'planned';
  }
  return label ?? '';
}

function measureEdgeLabelBox(text: string): { width: number; height: number } {
  if (!text) return { width: 0, height: 0 };
  const width = Math.ceil(text.length * 6.8) + 14;
  return { width, height: 20 };
}

async function computeElkLayout(
  arch: ProjectArchitecture,
  direction: 'LR' | 'TB',
  edgeMode: 'all' | 'focused',
): Promise<ComputedDiagramLayout> {
  const nodeMap = new Map(arch.nodes.map((n) => [n.id, n]));
  const plannedSet = new Set(arch.nodes.filter((n) => n.planned === true).map((n) => n.id));
  const sizedNodes = new Map(arch.nodes.map((node) => [node.id, measureNodeBox(node)]));

  // Always pass edge labels to ELK so layout reserves space cleanly outside every node box
  const elkGraph: ElkNode = {
    id: `root-${direction}`,
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction === 'LR' ? 'RIGHT' : 'DOWN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.spacing.nodeNodeBetweenLayers': direction === 'LR' ? '44' : '40',
      'elk.spacing.nodeNode': direction === 'LR' ? '22' : '22',
      'elk.spacing.edgeNode': '18',
      'elk.spacing.edgeEdge': '12',
      'elk.spacing.edgeLabel': '8',
      'elk.spacing.labelNode': '10',
      'elk.padding': '[top=12,left=12,bottom=12,right=12]',
      'elk.edgeLabels.placement': 'CENTER',
    },
    children: arch.nodes.map((node) => {
      const size = sizedNodes.get(node.id)!;
      return {
        id: node.id,
        width: size.width,
        height: size.height,
      };
    }),
    edges: arch.edges.map((edge, idx) => {
      const planned = plannedSet.has(edge.from) || plannedSet.has(edge.to);
      const text = edgeLabelDisplayText(edge.label, planned);
      const box = measureEdgeLabelBox(text);
      return {
        id: `e-${idx}`,
        sources: [edge.from],
        targets: [edge.to],
        ...(text
          ? {
              labels: [
                {
                  text,
                  width: box.width,
                  height: box.height,
                },
              ],
            }
          : {}),
      };
    }),
  };

  const laidOut: ElkNode = await elk.layout(elkGraph);

  const nodes: LayoutNode[] = (laidOut.children ?? []).map((child) => {
    const raw = nodeMap.get(child.id)!;
    const sized = sizedNodes.get(child.id)!;
    return {
      id: raw.id,
      label: raw.label,
      lines: sized.lines,
      detail: raw.detail,
      kind: raw.kind,
      planned: raw.planned === true,
      x: child.x ?? 0,
      y: child.y ?? 0,
      width: child.width ?? sized.width,
      height: child.height ?? sized.height,
    };
  });

  const graphWidth = Math.max(260, Math.ceil(laidOut.width ?? 600));
  const graphHeight = Math.max(200, Math.ceil(laidOut.height ?? 300));

  const edges: LayoutEdge[] = (laidOut.edges ?? []).map((elkEdge, idx) => {
    const raw = arch.edges[idx];
    const extendedEdge = elkEdge as {
      sections?: Array<{
        startPoint: { x: number; y: number };
        bendPoints?: Array<{ x: number; y: number }>;
        endPoint: { x: number; y: number };
      }>;
    };
    const section = extendedEdge.sections?.[0];
    const pts: Array<{ x: number; y: number }> = [];
    if (section) {
      pts.push(section.startPoint);
      if (section.bendPoints) pts.push(...section.bendPoints);
      pts.push(section.endPoint);
    }

    const fromNode = nodeMap.get(raw.from);
    const toNode = nodeMap.get(raw.to);
    const planned = plannedSet.has(raw.from) || plannedSet.has(raw.to);
    const displayText = edgeLabelDisplayText(raw.label, planned);
    const box = measureEdgeLabelBox(displayText);
    const lbl = elkEdge.labels?.[0];

    return {
      id: elkEdge.id,
      from: raw.from,
      to: raw.to,
      fromLabel: fromNode?.label ?? raw.from,
      toLabel: toNode?.label ?? raw.to,
      label: raw.label,
      planned,
      path: buildSvgPath(pts),
      labelX: lbl?.x ?? 0,
      labelY: lbl?.y ?? 0,
      labelWidth: lbl?.width ?? box.width,
      labelHeight: lbl?.height ?? box.height,
    };
  });

  return {
    direction,
    edgeMode,
    width: graphWidth,
    height: graphHeight,
    nodes,
    edges,
  };
}

export async function buildArchitectureViewData(
  arch: ProjectArchitecture,
): Promise<ArchitectureViewData> {
  const desktopEdgeMode: 'all' | 'focused' = arch.edges.length > 6 ? 'focused' : 'all';
  const mobileEdgeMode: 'all' | 'focused' = 'focused';

  const [lrLayout, tbDesktop, tbMobile] = await Promise.all([
    computeElkLayout(arch, 'LR', desktopEdgeMode),
    computeElkLayout(arch, 'TB', desktopEdgeMode),
    computeElkLayout(arch, 'TB', mobileEdgeMode),
  ]);

  const desktop: ComputedDiagramLayout =
    arch.direction === 'LR' && lrLayout.width <= DESKTOP_DIAGRAM_MAX_WIDTH ? lrLayout : tbDesktop;

  const mobile: ComputedDiagramLayout =
    arch.edges.length <= 5 && tbMobile.width <= MOBILE_DIAGRAM_MAX_WIDTH
      ? { ...tbMobile, edgeMode: 'all' }
      : tbMobile;

  const nodeMap = new Map(arch.nodes.map((n) => [n.id, n]));
  const plannedSet = new Set(arch.nodes.filter((n) => n.planned === true).map((n) => n.id));

  const nodes = arch.nodes.map((node) => ({
    ...node,
    planned: node.planned === true,
    incoming: arch.edges
      .filter((e) => e.to === node.id)
      .map((e) => ({
        from: e.from,
        fromLabel: nodeMap.get(e.from)?.label ?? e.from,
        label: e.label,
        planned: plannedSet.has(e.from) || plannedSet.has(e.to),
      })),
    outgoing: arch.edges
      .filter((e) => e.from === node.id)
      .map((e) => ({
        to: e.to,
        toLabel: nodeMap.get(e.to)?.label ?? e.to,
        label: e.label,
        planned: plannedSet.has(e.from) || plannedSet.has(e.to),
      })),
  }));

  return {
    desktop,
    mobile,
    lr: lrLayout,
    tb: tbDesktop,
    nodes,
  };
}
