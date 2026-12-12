import { HttpClient, HttpEvent, HttpEventType } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { filter, map, Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { Profile, UpdateProfileDto } from '../interfaces/profile.interface';
import { AuthService } from './auth.service';

/** Progress of an avatar upload; `done` carries the updated profile */
export type AvatarUploadEvent =
  | { type: 'progress'; percent: number }
  | { type: 'done'; profile: Profile };

@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly API_URL = `${environment.API_URL.replace(/\/+$/, '')}/profile`;

  /** The logged-in user's profile, shared by the header and the profile page */
  readonly profile = signal<Profile | null>(null);

  /** Name to show in the UI: display name, else the email from the token */
  readonly displayName = computed(
    () => this.profile()?.displayName || this.authService.currentUserSig() || ''
  );

  constructor() {
    // Load on login, forget on logout
    effect(() => {
      if (this.authService.currentUserSig()) {
        this.load().subscribe({
          error: err => console.warn('Could not load profile', err),
        });
      } else {
        this.profile.set(null);
      }
    });
  }

  /** GET /profile */
  load(): Observable<Profile> {
    return this.http.get<Profile>(this.API_URL).pipe(tap(p => this.profile.set(p)));
  }

  /** PATCH /profile */
  update(changes: UpdateProfileDto): Observable<Profile> {
    return this.http.patch<Profile>(this.API_URL, changes).pipe(tap(p => this.profile.set(p)));
  }

  /** POST /profile/avatar as multipart, reporting upload progress */
  uploadAvatar(file: File): Observable<AvatarUploadEvent> {
    const body = new FormData();
    body.append('avatar', file);

    return this.http
      .post<Profile>(`${this.API_URL}/avatar`, body, { reportProgress: true, observe: 'events' })
      .pipe(
        map((event: HttpEvent<Profile>): AvatarUploadEvent | null => {
          if (event.type === HttpEventType.UploadProgress) {
            const percent = event.total ? Math.round((100 * event.loaded) / event.total) : 0;
            return { type: 'progress', percent };
          }
          if (event.type === HttpEventType.Response && event.body) {
            this.profile.set(event.body);
            return { type: 'done', profile: event.body };
          }
          return null;
        }),
        filter((e): e is AvatarUploadEvent => e !== null)
      );
  }

  /** DELETE /profile/avatar */
  deleteAvatar(): Observable<Profile> {
    return this.http.delete<Profile>(`${this.API_URL}/avatar`).pipe(tap(p => this.profile.set(p)));
  }
}
