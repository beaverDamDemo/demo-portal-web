import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { CreateTodoDto, Todo, UpdateTodoDto } from '../interfaces/todo.interface';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class TodosService {
  private API_URL = `${environment.API_URL.replace(/\/+$/, '')}/todos`;

  constructor(private http: HttpClient) { }

  /** GET /todos — the user's todos, newest first */
  findAllTodos(): Observable<Todo[]> {
    return this.http.get<Todo[]>(`${this.API_URL}`);
  }

  /** GET /todos/:id — 404 if missing or not owned by the user */
  getTodoById(id: number): Observable<Todo> {
    return this.http.get<Todo>(`${this.API_URL}/${id}`);
  }

  /** POST /todos */
  createTodo(todo: CreateTodoDto): Observable<Todo> {
    return this.http.post<Todo>(`${this.API_URL}`, todo);
  }

  /** PATCH /todos/:id — partial update */
  updateTodo(id: number, changes: UpdateTodoDto): Observable<Todo> {
    return this.http.patch<Todo>(`${this.API_URL}/${id}`, changes);
  }

  /** PUT /todos/:id/completed — flips completed true<->false (no body) */
  toggleTodoCompleted(id: number): Observable<Todo> {
    return this.http.put<Todo>(`${this.API_URL}/${id}/completed`, null);
  }

  /** DELETE /todos/:id */
  deleteTodo(id: number): Observable<void> {
    return this.http.delete<void>(`${this.API_URL}/${id}`);
  }
}
