import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { AircraftMetadataDialog } from './aircraft-metadata-dialog/aircraft-metadata-dialog';
import { FlightDataService } from '../../services/flight-data-service';

interface SpecTile {
  label: string;
  value: string;
  icon: string;
}

@Component({
  selector: 'app-ljubljana-venice-to-thailand-component',
  imports: [DatePipe, MatIconModule, MatButtonModule, AircraftMetadataDialog],
  templateUrl: './ljubljana-venice-to-thailand-component.html',
  styleUrl: './ljubljana-venice-to-thailand-component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LjubljanaVeniceToThailandComponent implements OnInit {
  private flightDataService = inject(FlightDataService);

  flights = signal<any[]>([]);
  loading = signal<boolean>(true);
  error = signal<string | null>(null);
  expanded = signal<Record<number, boolean>>({});

  readonly skeletons = [0, 1, 2];

  ngOnInit() {
    this.loadFlights();
  }

  loadFlights() {
    this.loading.set(true);
    this.error.set(null);
    this.flightDataService.getFlightsToThailand().subscribe({
      next: (flights) => {
        if (!Array.isArray(flights)) {
          this.error.set('Unexpected response from the server.');
          this.flights.set([]);
        } else {
          // Fix date strings: pad hour to two digits if needed
          const fixDate = (dateStr: string) => dateStr?.replace(/T(\d:)/, 'T0$1');
          this.flights.set(flights.map(flight => ({
            ...flight,
            departure: { ...flight.departure, scheduled: fixDate(flight.departure?.scheduled) },
            arrival: { ...flight.arrival, scheduled: fixDate(flight.arrival?.scheduled) },
          })));
        }
        this.expanded.set({});
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Failed to load flights.');
        this.flights.set([]);
        this.loading.set(false);
      }
    });
  }

  toggleDetails(index: number) {
    this.expanded.update(state => ({ ...state, [index]: !state[index] }));
  }

  hasDetails(flight: any): boolean {
    return !!(flight.aircraftSpecs || flight.aircraftMetadata || flight.aircraft);
  }

  airlineInitials(name: string | undefined): string {
    if (!name) return '?';
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  }

  /** Only the specs that actually have a value, so the grid never shows "undefined". */
  specTiles(specs: any): SpecTile[] {
    if (!specs) return [];
    const tiles: (SpecTile | null)[] = [
      this.tile('Manufacturer', specs.manufacturer, 'factory'),
      this.tile('Capacity', specs.capacity, 'airline_seat_recline_normal'),
      this.tile('Range', specs.range_km, 'route', 'km'),
      this.tile('Engines', specs.engines, 'settings'),
      this.tile('Length', specs.length_m, 'straighten', 'm'),
      this.tile('Wingspan', specs.wingspan_m, 'open_in_full', 'm'),
      this.tile('Height', specs.height_m, 'height', 'm'),
      this.tile('First flight', specs.first_flight, 'history'),
    ];
    return tiles.filter((t): t is SpecTile => t !== null);
  }

  private tile(label: string, raw: unknown, icon: string, unit?: string): SpecTile | null {
    if (raw === null || raw === undefined || raw === '') return null;
    const value = typeof raw === 'number' ? raw.toLocaleString() : String(raw);
    return { label, icon, value: unit ? `${value} ${unit}` : value };
  }
}
