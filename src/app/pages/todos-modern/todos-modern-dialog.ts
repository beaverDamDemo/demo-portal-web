import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { TodosService } from '../../services/todos-service';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { CommonModule } from '@angular/common';
import { Todo, UpdateTodoDto } from '../../interfaces/todo.interface';

interface TodoForm {
  name: FormControl<string | null>;
  description: FormControl<string | null>;
}

/** Pass `{ todo }` to edit an existing todo; omit data to create a new one. */
export interface TodoDialogData {
  todo?: Todo;
}

@Component({
  selector: 'app-todos-modern-dialog',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatSnackBarModule],
  templateUrl: './todos-modern-dialog.html',
  styleUrl: './todos-modern-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TodosModernDialogComponent {
  private fb = inject(FormBuilder);
  private todosService = inject(TodosService);
  private snack = inject(MatSnackBar);
  public dialogRef = inject(MatDialogRef<TodosModernDialogComponent>);
  private data = inject<TodoDialogData | null>(MAT_DIALOG_DATA, { optional: true });

  readonly editing = this.data?.todo ?? null;
  saving_sig = signal(false);

  form = this.fb.group<TodoForm>({
    name: this.fb.control(this.editing?.name ?? '', {
      validators: [Validators.required, Validators.maxLength(100), Validators.pattern(/\S/)],
    }),
    description: this.fb.control(this.editing?.description ?? '', { validators: [Validators.maxLength(500)] }),
  });

  onSubmit() {
    if (this.form.invalid || this.saving_sig()) return;
    const name = this.form.value.name!.trim();
    const description = this.form.value.description?.trim() ?? '';

    let request$;
    if (this.editing) {
      const changes = this.changedFields(name, description);
      if (Object.keys(changes).length === 0) return this.dialogRef.close(null);
      request$ = this.todosService.updateTodo(this.editing.id, changes);
    } else {
      request$ = this.todosService.createTodo({ name, ...(description ? { description } : {}), completed: false });
    }

    this.saving_sig.set(true);
    request$.subscribe({
      next: (todo: Todo) => this.dialogRef.close(todo),
      error: (err) => {
        this.saving_sig.set(false);
        const action = this.editing ? 'update' : 'create';
        console.error(`Failed to ${action} todo from dialog`, err);
        const isBackendSleeping = err && (err.status === 0 || err.status === 503 || err.status === 504);
        const message = isBackendSleeping
          ? `Failed to ${action} todo. Is the backend sleeping maybe?`
          : err?.status === 404 ? 'Todo not found — it may have been deleted.' : `Failed to ${action} todo`;
        this.snack.open(message, 'Close', { duration: 8000, panelClass: ['snackbar-error'] });
      }
    });
  }

  /** Only send what actually changed, since PATCH is a partial update. */
  private changedFields(name: string, description: string): UpdateTodoDto {
    const changes: UpdateTodoDto = {};
    if (name !== this.editing!.name) changes.name = name;
    if (description !== (this.editing!.description ?? '')) changes.description = description;
    return changes;
  }

  onCancel() {
    this.dialogRef.close(null);
  }
}
