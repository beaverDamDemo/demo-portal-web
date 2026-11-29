export interface Todo {
  id: number;
  name: string;
  description?: string | null;
  completed: boolean;
  createdAt: string;
}

/** Body for POST /demo-portal/todos */
export interface CreateTodoDto {
  name: string;
  description?: string;
  completed?: boolean;
}

/** Body for PATCH /demo-portal/todos/:id — all fields optional; name must not be empty if sent */
export type UpdateTodoDto = Partial<CreateTodoDto>;
