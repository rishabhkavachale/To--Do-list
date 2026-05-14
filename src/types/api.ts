export type Role = "ADMIN" | "MEMBER";
export type TaskStatus = "TODO" | "IN_PROGRESS" | "BLOCKED" | "DONE";

export type ApiUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
};

export type ApiTask = {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  dueDate: string | null;
  assigneeId: string | null;
  projectId: string;
  assignee: ApiUser | null;
  createdAt: string;
  updatedAt: string;
};

export type ApiProject = {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  owner: ApiUser;
  members: { user: ApiUser }[];
  tasks: ApiTask[];
  createdAt: string;
  updatedAt: string;
};
