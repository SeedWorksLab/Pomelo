export type ProjectStatus = 'active' | 'parked' | 'finished';

export interface Project {
  id: string;
  name: string;
  status: ProjectStatus;
  parentId: string | null;
  position: number;
  archived: boolean;
  trashedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectRequirement {
  id: string;
  projectId: string;
  title: string;
  done: boolean;
  value: number;
  difficulty: number;
  priceEur: number;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectPhase {
  id: string;
  projectId: string;
  name: string;
  prerequisites: string;
  budgetEur: number;
  spendEur: number;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectStats {
  requirementCount: number;
  doneCount: number;
  percentDone: number;
  totalSpendEur: number;
  totalBudgetEur: number;
  totalValue: number;
  doneValue: number;
}
