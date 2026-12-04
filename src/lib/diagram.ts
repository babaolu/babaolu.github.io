import ELK, { type ElkNode } from 'elkjs/lib/elk.bundled.js';
import type { ArchitectureNode, ArchitectureNodeKind, ProjectArchitecture } from './portfolio.js';

export interface LayoutNode {
  id: string;
  label: string;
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
  labelX?: number;
  labelY?: number;
  labelWidth?: number;
  labelHeight?: number;
}

export interface ComputedDiagramLayout {
  direction: 'LR' | 'TB';
  width: number;
  height: number;
  nodes: LayoutNode[];
  edges: LayoutEdge[];
}

export interface ArchitectureViewData {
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

function buildSvgPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  const [first, ...rest] = points;
  const cmds = [`M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`];
  for (const pt of rest) {
    cmds.push(`L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
  }
  return cmds.join(' ');
}

function estimateNodeSize(node: ArchitectureNode, direction: 'LR' | 'TB'): { width: number; height: number } {
  const baseWidth = direction === 'LR' ? 174 : 186;
  const extraLines = Math.max(0, Math.ceil(node.label.length / 22) - 2);
  const height = 66 + extraLines * 14 + (node.planned ? 8 : 0);
  return { width: baseWidth, height };
}

async function computeSingleDirection(
  arch: ProjectArchitecture,
  direction: 'LR' | 'TB',
): Promise<ComputedDiagramLayout> {
  const nodeMap = new Map(arch.nodes.map((n) => [n.id, n]));
  const plannedSet = new Set(arch.nodes.filter((n) => n.planned === true).map((n) => n.id));

  const elkGraph: ElkNode = {
    id: `root-${direction}`,
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction === 'LR' ? 'RIGHT' : 'DOWN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.spacing.nodeNodeBetweenLayers': direction === 'LR' ? '56' : '48',
      'elk.spacing.nodeNode': direction === 'LR' ? '26' : '22',
      'elk.spacing.edgeNode': '20',
      'elk.spacing.edgeEdge': '14',
      'elk.padding': '[top=16,left=16,bottom=16,right=16]',
      'elk.edgeLabels.placement': 'CENTER',
    },
    children: arch.nodes.map((node) => {
      const size = estimateNodeSize(node, direction);
      return {
        id: node.id,
        width: size.width,
        height: size.height,
      };
    }),
    edges: arch.edges.map((edge, idx) => ({
      id: `e-${idx}`,
      sources: [edge.from],
      targets: [edge.to],
      ...(edge.label
        ? {
            labels: [
              {
                text: edge.label,
                width: Math.min(132, Math.max(48, edge.label.length * 6.4 + 12)),
                height: 18,
              },
            ],
          }
        : {}),
    })),
  };

  const laidOut: ElkNode = await elk.layout(elkGraph);

  const nodes: LayoutNode[] = (laidOut.children ?? []).map((child) => {
    const raw = nodeMap.get(child.id)!;
    return {
      id: raw.id,
      label: raw.label,
      detail: raw.detail,
      kind: raw.kind,
      planned: raw.planned === true,
      x: child.x ?? 0,
      y: child.y ?? 0,
      width: child.width ?? 174,
      height: child.height ?? 66,
    };
  });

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
    const lbl = elkEdge.labels?.[0];
    const fromNode = nodeMap.get(raw.from);
    const toNode = nodeMap.get(raw.to);

    return {
      id: elkEdge.id,
      from: raw.from,
      to: raw.to,
      fromLabel: fromNode?.label ?? raw.from,
      toLabel: toNode?.label ?? raw.to,
      label: raw.label,
      planned: plannedSet.has(raw.from) || plannedSet.has(raw.to),
      path: buildSvgPath(pts),
      ...(lbl
        ? {
            labelX: lbl.x ?? 0,
            labelY: lbl.y ?? 0,
            labelWidth: lbl.width ?? 80,
            labelHeight: lbl.height ?? 18,
          }
        : {}),
    };
  });

  return {
    direction,
    width: Math.max(320, Math.ceil(laidOut.width ?? 600)),
    height: Math.max(220, Math.ceil(laidOut.height ?? 300)),
    nodes,
    edges,
  };
}

export async function buildArchitectureViewData(
  arch: ProjectArchitecture,
): Promise<ArchitectureViewData> {
  const [lr, tb] = await Promise.all([
    computeSingleDirection(arch, 'LR'),
    computeSingleDirection(arch, 'TB'),
  ]);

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

  return { lr, tb, nodes };
}
