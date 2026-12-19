// 目次（content/weeks.json）と、ステップ本体（content/steps/NNN.json）の読み込み
import catalogJson from '../../content/weeks.json';
import type { Catalog, CatalogStep, Step, Week } from './types';

export const catalog = catalogJson as Catalog;
export const weeks: Week[] = catalog.weeks;
export const allSteps: (CatalogStep & { week: number })[] = weeks.flatMap((w) => w.steps.map((s) => ({ ...s, week: w.id })));
/** コース全体のステップ数（仕様で固定。目次が全部そろう前でも変わらない） */
export const TOTAL_STEPS = 108;

const modules = import.meta.glob<{ default: Step }>('../../content/steps/*.json');
const pathOf = (id: string) => `../../content/steps/${id}.json`;
export const availableIds = new Set(
  Object.keys(modules)
    .map((p) => p.match(/(\d{3})\.json$/)?.[1])
    .filter((x): x is string => Boolean(x)),
);

export async function loadStep(id: string): Promise<Step | null> {
  const m = modules[pathOf(id)];
  return m ? (await m()).default : null;
}

export const catalogStep = (id: string) => allSteps.find((s) => s.id === id);
export const weekOf = (id: string) => weeks.find((w) => w.steps.some((s) => s.id === id));

export function neighbor(id: string, d: -1 | 1) {
  const i = allSteps.findIndex((s) => s.id === id);
  return i < 0 ? undefined : allSteps[i + d];
}

/** 分析カードを持つステップ（各回の最後のステップ）を、ステップ本体から集める。読み込みは同時に行う */
export async function loadCards(): Promise<{ week: Week; stepId: string; text: string }[]> {
  const targets = weeks.flatMap((w) => w.steps.filter((s) => availableIds.has(s.id)).map((s) => ({ w, id: s.id })));
  const loaded = await Promise.all(targets.map(async (t) => ({ ...t, st: await loadStep(t.id) })));
  return loaded.filter((x) => x.st?.card).map((x) => ({ week: x.w, stepId: x.id, text: x.st!.card! }));
}
