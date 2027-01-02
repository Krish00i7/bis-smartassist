/**
 * ICGE personalised certification roadmap (Milestone 10, Phase 10.5).
 *
 * Roadmap stages are built from the deterministic guide-based checklist.
 * Completion is tracked by the user through checklist progress. It shows
 * preparation progress only. It is not certification approval or a BIS decision.
 */

export type RoadmapStageId =
  | 'identification'
  | 'verification'
  | 'testing'
  | 'documents'
  | 'application'
  | 'post-certification';

export type StageCompletion = 'complete' | 'in-progress' | 'not-started';

export interface RoadmapTask {
  id: string;
  label: string;
  detail: string;
}

export interface RoadmapStageLink {
  label: string;
  url: string;
}

export interface RoadmapGuidanceStep {
  id: string;
  schemeName: string;
  title: string;
  detail: string;
  sourceGuide: string;
}

export interface RoadmapStage {
  id: RoadmapStageId;
  title: string;
  explanation: string;
  tasks: RoadmapTask[];
  /** General application steps from the original guides, placed in the matching stage. */
  guidanceSteps?: RoadmapGuidanceStep[];
  sourceLinks: RoadmapStageLink[];
  confirmationItems: string[];
}

export interface Roadmap {
  stages: RoadmapStage[];
  progressNote: string;
}

export interface RoadmapStageWithProgress extends RoadmapStage {
  completion: StageCompletion;
  completedTasks: number;
  totalTasks: number;
}

export interface RoadmapWithProgress extends Roadmap {
  stages: RoadmapStageWithProgress[];
  completedTasks: number;
  totalTasks: number;
}

export const ROADMAP_PROGRESS_NOTE =
  'Completion shows the preparation tasks you have ticked. It is not certification approval, a BIS decision or a compliance status.';

export const ROADMAP_STAGE_TITLES: Record<RoadmapStageId, { title: string; explanation: string }> = {
  identification: {
    title: '1. Product identification and classification',
    explanation:
      'Confirm what the product is, its intended use and the broad category. The classification is a suggestion for review, not a regulatory decision.',
  },
  verification: {
    title: '2. Standard and scheme verification',
    explanation:
      'Check the recorded catalogue status, the official BIS page, current Quality Control Orders or notifications, and which scheme could be relevant. Confirm current requirements before you prepare an application.',
  },
  testing: {
    title: '3. Testing and laboratory preparation',
    explanation:
      'Plan testing at a BIS laboratory or a BIS recognised or empanelled laboratory as applicable, and confirm the laboratory accepts your standard and scheme.',
  },
  documents: {
    title: '4. Document preparation',
    explanation:
      'Collect the product, location, test report and application details you will need. Confirm the official document list with BIS or the recognised laboratory.',
  },
  application: {
    title: '5. Official application preparation',
    explanation:
      'Prepare for the official BIS route for your role: online application, review, possible factory inspection, or jeweller registration for hallmarking. Confirm forms, fees and steps on official pages.',
  },
  'post-certification': {
    title: '6. Post-certification information',
    explanation:
      'After a grant or registration, follow the scheme conditions, surveillance duties and complaint channels that apply. This stage is shown where the verified guides support it.',
  },
};

export interface BuildRoadmapInput {
  checklist: Array<{ id: string; label: string; detail: string; schemeId?: string }>;
  links: Array<{ label: string; url: string; note: string }>;
  confirmationItems: string[];
  unresolvedAttributes: string[];
  hasStandards: boolean;
  steps?: Array<{ id: string; schemeName: string; title: string; detail: string; sourceGuide: string }>;
}

const STEP_STAGE: Record<string, RoadmapStageId> = {
  'pc-1': 'verification',
  'crs-1': 'verification',
  'fmcs-1': 'verification',
  'hm-1': 'verification',
  'pc-2': 'testing',
  'crs-2': 'testing',
  'hm-2': 'testing',
  'fmcs-2': 'documents',
  'crs-3': 'documents',
  'pc-3': 'application',
  'pc-4': 'application',
  'crs-4': 'application',
  'fmcs-3': 'application',
  'hm-3': 'application',
  'pc-5': 'post-certification',
  'hm-4': 'post-certification',
};

const STAGE_ORDER: RoadmapStageId[] = [
  'identification',
  'verification',
  'testing',
  'documents',
  'application',
  'post-certification',
];

const TASK_STAGE: Record<string, RoadmapStageId> = {
  'profile-confirmed': 'identification',
  'product-and-location': 'identification',
  'review-standards': 'verification',
  'standard-and-scheme': 'verification',
  'crs-notification': 'verification',
  'fmcs-scope': 'verification',
  'pc-test-report': 'testing',
  'crs-test-report': 'testing',
  'hm-centre': 'testing',
  'status-testing-done': 'documents',
  'pc-application-details': 'documents',
  'crs-application-details': 'documents',
  'fmcs-overseas-details': 'documents',
  'status-licence': 'documents',
  'status-unsure': 'documents',
  'pc-factory-qc': 'application',
  'fmcs-application': 'application',
  'hm-jeweller-registration': 'application',
  'pc-mark-conditions': 'post-certification',
  'crs-conformity': 'post-certification',
  'hm-invoice': 'post-certification',
};

const STAGE_LINK_URLS: Record<RoadmapStageId, string[]> = {
  identification: ['https://www.bis.gov.in/', 'https://standards.bis.gov.in/'],
  verification: [
    'https://www.bis.gov.in/',
    'https://standards.bis.gov.in/',
    'https://www.bis.gov.in/product-certification/product-certification-overview/',
    'https://www.bis.gov.in/product-certification/products-under-compulsory-certification/scheme-ii-registration-scheme/',
    'https://www.bis.gov.in/hallmarking-overview/',
  ],
  testing: [
    'https://www.bis.gov.in/laboratorys/laboratory-services-overview/',
    'https://www.bis.gov.in/hallmarking-overview/',
  ],
  documents: [
    'https://www.bis.gov.in/product-certification/product-certification-process/',
    'https://crsbis.in/',
    'https://www.bis.gov.in/hallmarking-overview/',
  ],
  application: [
    'https://www.bis.gov.in/product-certification/product-certification-process/',
    'https://www.bis.gov.in/product-certification/products-under-compulsory-certification/scheme-ii-registration-scheme/',
    'https://crsbis.in/',
    'https://www.bis.gov.in/hallmarking-overview/',
  ],
  'post-certification': [
    'https://www.bis.gov.in/product-certification/product-certification-process/',
    'https://www.bis.gov.in/consumer-overview/consumer-protection/',
    'https://www.manakonline.in/',
  ],
};

function stageConfirmationItems(stage: RoadmapStageId, items: string[], unresolved: string[]): string[] {
  if (stage === 'identification') {
    const out = [...unresolved];
    if (out.length === 0) out.push('Confirm that the product description and selected category match your actual product.');
    return out.slice(0, 3);
  }
  if (stage === 'verification') return items.slice(0, 2);
  if (stage === 'testing') return items.slice(2, 3);
  if (stage === 'documents') return items.slice(3, 4);
  if (stage === 'application') return items.slice(3, 4);
  return items.slice(0, 1);
}

/**
 * Groups checklist tasks into the six roadmap stages. Stages with no tasks
 * are left out so the roadmap never shows empty filler stages.
 */
export function buildRoadmap(input: BuildRoadmapInput): Roadmap {
  const stageTasks = new Map<RoadmapStageId, RoadmapTask[]>();
  for (const id of STAGE_ORDER) stageTasks.set(id, []);
  for (const item of input.checklist) {
    const stageId = TASK_STAGE[item.id] ?? 'documents';
    const tasks = stageTasks.get(stageId);
    if (!tasks) continue;
    if (tasks.some((task) => task.id === item.id)) continue;
    tasks.push({ id: item.id, label: item.label, detail: item.detail });
  }
  const stages: RoadmapStage[] = [];
  for (const id of STAGE_ORDER) {
    const tasks = stageTasks.get(id) ?? [];
    if (tasks.length === 0) continue;
    const allowedUrls = new Set(STAGE_LINK_URLS[id]);
    const sourceLinks = input.links
      .filter((link) => allowedUrls.has(link.url))
      .map((link) => ({ label: link.label, url: link.url }));
    const guidanceSteps = (input.steps ?? [])
      .filter((step) => STEP_STAGE[step.id] === id)
      .map((step) => ({
        id: step.id,
        schemeName: step.schemeName,
        title: step.title,
        detail: step.detail,
        sourceGuide: step.sourceGuide,
      }));
    stages.push({
      id,
      title: ROADMAP_STAGE_TITLES[id].title,
      explanation: ROADMAP_STAGE_TITLES[id].explanation,
      tasks,
      ...(guidanceSteps.length > 0 ? { guidanceSteps } : {}),
      sourceLinks,
      confirmationItems: stageConfirmationItems(id, input.confirmationItems, input.unresolvedAttributes),
    });
  }
  return { stages, progressNote: ROADMAP_PROGRESS_NOTE };
}

export function roadmapTaskIds(roadmap: Roadmap | null | undefined): string[] {
  if (!roadmap || !Array.isArray(roadmap.stages)) return [];
  return roadmap.stages.flatMap((stage) => stage.tasks.map((task) => task.id));
}

/**
 * Computes user-tracked completion for each stage. A stage is complete only
 * when all of its preparation tasks are ticked by the user.
 */
export function roadmapWithProgress(
  roadmap: Roadmap | null | undefined,
  progress: Record<string, boolean>,
): RoadmapWithProgress | null {
  if (!roadmap || !Array.isArray(roadmap.stages) || roadmap.stages.length === 0) return null;
  let completedTasks = 0;
  let totalTasks = 0;
  const stages: RoadmapStageWithProgress[] = roadmap.stages.map((stage) => {
    const total = stage.tasks.length;
    const done = stage.tasks.reduce((count, task) => count + (progress[task.id] ? 1 : 0), 0);
    totalTasks += total;
    completedTasks += done;
    const completion: StageCompletion = total > 0 && done === total ? 'complete' : done > 0 ? 'in-progress' : 'not-started';
    return { ...stage, completion, completedTasks: done, totalTasks: total };
  });
  return {
    stages,
    progressNote: roadmap.progressNote || ROADMAP_PROGRESS_NOTE,
    completedTasks,
    totalTasks,
  };
}

export function stageCompletionLabel(completion: StageCompletion): string {
  switch (completion) {
    case 'complete':
      return 'Complete (preparation progress)';
    case 'in-progress':
      return 'In progress';
    default:
      return 'Not started';
  }
}
