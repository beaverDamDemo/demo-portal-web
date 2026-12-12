import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { ProfileService } from '../../services/profile.service';
import { AVATAR_ALLOWED_TYPES, AVATAR_MAX_BYTES, PROFILE_LIMITS } from '../../interfaces/profile.interface';

@Component({
  selector: 'app-profile',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    MatSnackBarModule,
  ],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Profile implements OnInit {
  private readonly profileService = inject(ProfileService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly limits = PROFILE_LIMITS;
  readonly acceptTypes = AVATAR_ALLOWED_TYPES.join(',');

  readonly profile = this.profileService.profile;
  readonly displayName = this.profileService.displayName;
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);

  readonly editing = signal(false);
  readonly saving = signal(false);

  /** Local preview while an upload is in flight */
  readonly previewUrl = signal<string | null>(null);
  /** null when no upload is running */
  readonly uploadPercent = signal<number | null>(null);
  readonly removingAvatar = signal(false);
  readonly dragging = signal(false);

  readonly avatarSrc = computed(() => this.previewUrl() ?? this.profile()?.avatarUrl ?? null);
  readonly initials = computed(() => {
    const name = this.displayName();
    const parts = name.split(/[\s@._-]+/).filter(Boolean);
    return (parts.slice(0, 2).map(p => p[0]).join('') || '?').toUpperCase();
  });
  readonly completedPercent = computed(() => {
    const stats = this.profile()?.stats;
    return stats && stats.todos > 0 ? Math.round((100 * stats.completedTodos) / stats.todos) : 0;
  });
  readonly daysAsMember = computed(() => {
    const since = this.profile()?.memberSince;
    if (!since) return 0;
    return Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 86_400_000));
  });

  readonly form = this.fb.group({
    displayName: ['', Validators.maxLength(PROFILE_LIMITS.displayName)],
    jobTitle: ['', Validators.maxLength(PROFILE_LIMITS.jobTitle)],
    location: ['', Validators.maxLength(PROFILE_LIMITS.location)],
    bio: ['', Validators.maxLength(PROFILE_LIMITS.bio)],
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearPreview());
  }

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.profileService.load().subscribe({
      next: () => this.loading.set(false),
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.loadError.set(
          this.isBackendDown(err)
            ? 'Could not reach the server. Is the backend sleeping maybe? Try again in a minute.'
            : 'Could not load your profile.'
        );
      },
    });
  }

  // ---- Edit form ----

  startEditing(): void {
    const p = this.profile();
    this.form.reset({
      displayName: p?.displayName ?? '',
      jobTitle: p?.jobTitle ?? '',
      location: p?.location ?? '',
      bio: p?.bio ?? '',
    });
    this.editing.set(true);
  }

  cancelEditing(): void {
    this.editing.set(false);
  }

  save(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    // Every field is sent; an empty string clears it on the server
    this.profileService.update(this.form.getRawValue()).subscribe({
      next: () => {
        this.saving.set(false);
        this.editing.set(false);
        this.notify('Profile saved', 'success');
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.notify(this.errorMessage(err, 'Could not save your profile'), 'error');
      },
    });
  }

  // ---- Avatar ----

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // let the same file be picked again
    if (file) this.upload(file);
  }

  onDragOver(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    this.dragging.set(true);
  }

  onDragLeave(): void {
    this.dragging.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files[0];
    if (file) this.upload(file);
  }

  upload(file: File): void {
    if (this.uploadPercent() !== null) return;

    if (!AVATAR_ALLOWED_TYPES.includes(file.type)) {
      this.notify('Please pick a JPEG, PNG or WebP image', 'error');
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      this.notify('The image is too big. The limit is 5 MB.', 'error');
      return;
    }

    this.clearPreview();
    this.previewUrl.set(URL.createObjectURL(file));
    this.uploadPercent.set(0);

    this.profileService.uploadAvatar(file).subscribe({
      next: event => {
        if (event.type === 'progress') this.uploadPercent.set(event.percent);
      },
      complete: () => {
        this.uploadPercent.set(null);
        this.clearPreview();
        this.notify('Profile picture updated', 'success');
      },
      error: (err: HttpErrorResponse) => {
        this.uploadPercent.set(null);
        this.clearPreview();
        this.notify(this.errorMessage(err, 'Could not upload the picture'), 'error');
      },
    });
  }

  removeAvatar(): void {
    this.removingAvatar.set(true);
    this.profileService.deleteAvatar().subscribe({
      next: () => {
        this.removingAvatar.set(false);
        this.notify('Profile picture removed', 'success');
      },
      error: (err: HttpErrorResponse) => {
        this.removingAvatar.set(false);
        this.notify(this.errorMessage(err, 'Could not remove the picture'), 'error');
      },
    });
  }

  private clearPreview(): void {
    const url = this.previewUrl();
    if (url) URL.revokeObjectURL(url);
    this.previewUrl.set(null);
  }

  // ---- Helpers ----

  private isBackendDown(err: HttpErrorResponse): boolean {
    return err.status === 0 || err.status === 504;
  }

  private errorMessage(err: HttpErrorResponse, fallback: string): string {
    if (this.isBackendDown(err)) return `${fallback}. Is the backend sleeping maybe?`;
    if (err.status === 503) return 'Picture uploads are not enabled on the server yet.';
    if (err.status === 413) return 'The image is too big. The limit is 5 MB.';
    const message = err.error?.message;
    if (Array.isArray(message)) return message.join('. ');
    if (typeof message === 'string' && err.status >= 400 && err.status < 500) return message;
    return fallback;
  }

  private notify(message: string, kind: 'success' | 'error'): void {
    this.snackBar.open(message, 'Close', {
      panelClass: [`snackbar-${kind}`],
      duration: kind === 'error' ? 8000 : 3000,
    });
  }
}
