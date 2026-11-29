import { ChangeDetectionStrategy, Component, inject, OnInit, signal, Signal } from '@angular/core';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { ConfirmDeleteDialogComponent } from '../../components/confirm-delete-dialog/confirm-delete-dialog';
import { TodosService } from '../../services/todos-service';
import { Todo } from '../../interfaces/todo.interface';
import { FormBuilder, FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatListModule } from '@angular/material/list';
import { MatSnackBar } from '@angular/material/snack-bar';
import { debounceTime } from 'rxjs';
import { TodosModernDialogComponent } from '../todos-modern/todos-modern-dialog';

interface TodoForm {
  name: FormControl<string>;
  description: FormControl<string>;
}

@Component({
  selector: 'app-todos-component',
  imports: [
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatCheckboxModule,
    MatButtonModule,
    MatIconModule,
    MatListModule,
    ReactiveFormsModule,
    MatDialogModule,
  ],
  templateUrl: './todos-component.html',
  styleUrl: './todos-component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TodosComponent implements OnInit {
  private fb = inject(FormBuilder);
  form!: FormGroup<TodoForm>;
  todos_sig = signal<Todo[]>([]);
  loading_sig = signal<boolean>(true);
  expanded_sig = signal<Record<number, boolean>>({});
  private _snackBar = inject(MatSnackBar);
  private dialog = inject(MatDialog);

  constructor(private todosService: TodosService) { }

  ngOnInit(): void {
    this.loadTodos();

    const savedDraft = localStorage.getItem('todoDraft');
    const draft = savedDraft ? JSON.parse(savedDraft) : null;

    this.form = this.fb.group<TodoForm>({
      name: this.fb.control(draft?.name || '', {
        validators: [Validators.required, Validators.maxLength(100), Validators.pattern(/\S/)]
      }),
      description: this.fb.control(draft?.description || '', {
        validators: [Validators.maxLength(500)]
      })
    });

    this.form.valueChanges.pipe(debounceTime(300)).subscribe(value => {
      localStorage.setItem('todoDraft', JSON.stringify(value));
    });
  }

  loadTodos(): void {
    this.loading_sig.set(true);
    this.todosService.findAllTodos().subscribe({
      next: (data) => {
        this.todos_sig.set(data);
        this.expanded_sig.set({});
        this.loading_sig.set(false);
      },
      error: (err) => {
        this.loading_sig.set(false);
        console.error('Failed to load todos', err);
        const isBackendSleeping = err && (err.status === 0 || err.status === 503 || err.status === 504);
        const message = isBackendSleeping
          ? 'Failed to load todos. Is the backend sleeping maybe?'
          : 'Failed to load todos';
        this._snackBar.open(message, 'Close', {
          panelClass: ['snackbar-error'],
          duration: 12500
        });
      }
    });
  }

  toggleDescription(id: number) {
    const current = this.expanded_sig();
    const next: Record<number, boolean> = { ...current };
    next[id] = !next[id];
    this.expanded_sig.set(next);
  }

  addTodo() {
    if (this.form.invalid) return;

    const name = this.form.value.name!.trim();
    const description = this.form.value.description?.trim() ?? '';
    this.form.reset();
    // Create a temporary optimistic todo (negative id = not saved yet, see isPending)
    const tempId = -Date.now();
    const optimisticTodo: Todo = {
      id: tempId,
      name,
      description,
      completed: false,
      createdAt: new Date().toISOString()
    };

    this.todos_sig.update(list => [optimisticTodo, ...list]);

    /**
    // Fire the request
    // Replace the optimistic todo with the real one from backend
    // On error, Roll back optimistic update
     */
    this.todosService.createTodo({
      name,
      ...(description ? { description } : {}),
      completed: false
    }).subscribe({
      next: (newTodo: Todo) => {
        this.todos_sig.update(list =>
          list.map(t => t.id === tempId ? newTodo : t)
        );
        localStorage.removeItem('todoDraft');
      },
      error: (err) => {
        console.error('Failed to create todo', err);
        this.todos_sig.update(list => list.filter(t => t.id !== tempId));
      }
    });
  }

  /** True while an optimistically-added todo is waiting for its real id from the backend. */
  isPending(todo: Todo): boolean {
    return todo.id < 0;
  }

  editTodo(todo: Todo): void {
    if (this.isPending(todo)) return;
    this.dialog.open(TodosModernDialogComponent, { data: { todo } })
      .afterClosed().subscribe((updated: Todo | null) => {
        if (updated) this.todos_sig.update(list => list.map(t => t.id === updated.id ? updated : t));
      });
  }

  updateTodoCompleted(todo: Todo): void {
    if (this.isPending(todo)) return;
    this.todosService.toggleTodoCompleted(todo.id).subscribe({
      next: (updated) => {
        if (!updated) return;
        this.todos_sig.update(list => list.map(t => t.id === updated.id ? updated : t));
      },
      error: (err) => console.error('Failed to update todo', err)
    });
  }

  deleteTodo(id: number): void {
    const todo = this.todos_sig().find(t => t.id === id);
    if (!todo || this.isPending(todo)) return;
    this.dialog.open(ConfirmDeleteDialogComponent, {
      data: { itemName: todo?.name || 'this todo' },
    }).afterClosed().subscribe(result => {
      if (result) {
        this.todosService.deleteTodo(id).subscribe({
          next: () => {
            this.todos_sig.update(list => list.filter(t => t.id != id));
          },
          error: (err) => console.error('Failed to delete todo', err)
        });
      }
    });
  }
}
