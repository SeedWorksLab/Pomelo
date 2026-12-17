export interface Notebook {
  id: string;
  name: string;
  parentId: string | null;
  position: number;
  archived: boolean;
  trashedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotebookSection {
  id: string;
  notebookId: string;
  name: string;
  color: string;
  position: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
