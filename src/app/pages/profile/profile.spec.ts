import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpEventType } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { Profile } from './profile';
import { Profile as ProfileData } from '../../interfaces/profile.interface';
import { AuthService } from '../../services/auth.service';
import { environment } from '../../../environments/environment';

const PROFILE_URL = `${environment.API_URL.replace(/\/+$/, '')}/profile`;

const profileData: ProfileData = {
  id: 1,
  email: 'ada@example.com',
  displayName: 'Ada Lovelace',
  jobTitle: 'Analyst',
  location: 'London',
  bio: 'First programmer.',
  avatarUrl: null,
  memberSince: '2026-01-01T00:00:00.000Z',
  stats: { todos: 4, completedTodos: 3 },
};

describe('Profile', () => {
  let fixture: ComponentFixture<Profile>;
  let component: Profile;
  let http: HttpTestingController;

  /** The page and the service (on login) both load the profile */
  function flushProfile(data: ProfileData = profileData) {
    http.match(PROFILE_URL).forEach(req => req.flush(data));
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Profile],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideNoopAnimations(),
      ],
    }).compileComponents();

    TestBed.inject(AuthService).currentUserSig.set('ada@example.com');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Profile);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('shows the loaded profile and stats', async () => {
    flushProfile();
    await fixture.whenStable();
    const text: string = fixture.nativeElement.textContent;

    expect(text).toContain('Ada Lovelace');
    expect(text).toContain('Analyst');
    expect(text).toContain('First programmer.');
    expect(text).toContain('75% of todos done');
  });

  it('falls back to the email and initials when there is no display name', async () => {
    flushProfile({ ...profileData, displayName: null });
    await fixture.whenStable();

    expect(component.displayName()).toBe('ada@example.com');
    expect(component.initials()).toBe('AE');
  });

  it('sends the edited fields and leaves edit mode', async () => {
    flushProfile();
    component.startEditing();
    component.form.controls.jobTitle.setValue('Mathematician');
    component.form.controls.bio.setValue('');
    component.save();

    const req = http.expectOne(r => r.method === 'PATCH' && r.url === PROFILE_URL);
    expect(req.request.body).toEqual({
      displayName: 'Ada Lovelace',
      jobTitle: 'Mathematician',
      location: 'London',
      bio: '',
    });
    req.flush({ ...profileData, jobTitle: 'Mathematician', bio: null });
    await fixture.whenStable();

    expect(component.editing()).toBeFalse();
    expect(component.profile()?.jobTitle).toBe('Mathematician');
  });

  it('rejects files that are too big or not images without calling the API', () => {
    flushProfile();
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
    const pdf = new File(['%PDF'], 'doc.pdf', { type: 'application/pdf' });

    component.upload(big);
    component.upload(pdf);

    http.expectNone(`${PROFILE_URL}/avatar`);
    expect(component.uploadPercent()).toBeNull();
  });

  it('uploads the avatar as multipart and reports progress', () => {
    flushProfile();
    const file = new File(['img'], 'me.png', { type: 'image/png' });

    component.upload(file);
    expect(component.previewUrl()).not.toBeNull();

    const req = http.expectOne(`${PROFILE_URL}/avatar`);
    expect(req.request.method).toBe('POST');
    expect((req.request.body as FormData).get('avatar')).toBe(file);

    req.event({ type: HttpEventType.UploadProgress, loaded: 50, total: 100 });
    expect(component.uploadPercent()).toBe(50);

    req.flush({ ...profileData, avatarUrl: 'https://example.com/a.webp' });
    expect(component.uploadPercent()).toBeNull();
    expect(component.previewUrl()).toBeNull();
    expect(component.avatarSrc()).toBe('https://example.com/a.webp');
  });

  it('keeps the old avatar when the server has uploads turned off', () => {
    flushProfile();
    component.upload(new File(['img'], 'me.png', { type: 'image/png' }));

    http
      .expectOne(`${PROFILE_URL}/avatar`)
      .flush({ message: 'Avatar uploads are not enabled' }, { status: 503, statusText: 'Service Unavailable' });

    expect(component.uploadPercent()).toBeNull();
    expect(component.avatarSrc()).toBeNull();
  });
});
