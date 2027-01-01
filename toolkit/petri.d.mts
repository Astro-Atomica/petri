export type Id = string | number;
export interface Point {
  x: number;
  y: number;
}
export interface PetriNode {
  id: Id;
  label?: string;
  name?: string;
  group?: Id;
  color?: string;
  emphasis?: boolean;
  detail?: string;
  [key: string]: unknown;
}
export interface Branch extends PetriNode {
  children?: readonly Branch[];
}
export interface Edge {
  source: Id;
  target: Id;
  label?: string;
  directed?: boolean;
  [key: string]: unknown;
}
export type Graph = {
  nodes: readonly PetriNode[];
  directed?: boolean;
  kind?: "graph" | "tree";
} & ({ edges?: readonly Edge[]; links?: never } | { links: readonly Edge[]; edges?: never });
export type Input = Graph | Branch | readonly Branch[];
export type NodeRecord = PetriNode & { label: string };
export interface Model {
  nodes: NodeRecord[];
  edges: Edge[];
  directed: boolean;
  kind: "graph" | "tree";
}
export type Shading = "auto" | "flat" | "center" | "edge";
export type Theme = "classic" | "blood" | "shaded" | "glow";
export type View = "cells" | "links";
export interface State {
  view: View;
  theme: Theme;
  shading: Shading;
  selected: Id | null;
  scope: Id | null;
  path: Id[];
  zoom: number;
  nodeCount: number;
  edgeCount: number;
  collapsed: Id[];
  matches: Id[];
}
export interface Options {
  data?: Input;
  view?: View;
  theme?: Theme;
  shading?: Shading;
  ariaLabel?: string;
  animate?: boolean;
  semanticZoom?: boolean;
  position?: (node: NodeRecord) => Point;
  color?: (node: NodeRecord) => string | undefined;
  onChange?: (state: State) => void;
  onSelect?: (node: NodeRecord | null) => void;
  onMove?: (node: NodeRecord, point: Point) => void;
}
export interface Viewer {
  setData(input: Input): void;
  openBranch(id: Id | null): boolean;
  up(): boolean;
  setView(mode: View): void;
  setTheme(theme: Theme): void;
  setShading(shading: Shading): void;
  focus(id: Id | null): void;
  search(text: string): Id[];
  toggle(id: Id): boolean;
  zoom(factor: number): void;
  fit(): void;
  getPositions(): Map<Id, Point>;
  getState(): State;
  destroy(): void;
}
export function normalize(input: Input): Model;
export function layout(input: Input): Map<Id, Point>;
export function createPetri(host: HTMLElement, options?: Options): Viewer;

export function indexTree(input: Input): (id?: Id | null) => {
  path: NodeRecord[];
  children: NodeRecord[];
  descendants: number;
  leaves: number;
};
