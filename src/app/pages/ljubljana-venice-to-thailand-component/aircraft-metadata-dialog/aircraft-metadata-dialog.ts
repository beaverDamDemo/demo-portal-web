import { Component, Input } from '@angular/core';

interface MetaRow {
  label: string;
  value: string;
}

const FIELDS: [key: string, label: string][] = [
  ['model', 'Model'],
  ['type', 'Type'],
  ['manufacturer', 'Manufacturer'],
  ['registration', 'Registration'],
  ['icao24', 'ICAO24'],
  ['serialNumber', 'Serial number'],
  ['owner', 'Owner'],
  ['built', 'Built'],
];

/** Inline panel with registration-level details for one aircraft. */
@Component({
  selector: 'aircraft-metadata-dialog',
  templateUrl: './aircraft-metadata-dialog.html',
  styleUrls: ['./aircraft-metadata-dialog.scss']
})
export class AircraftMetadataDialog {
  @Input() aircraft: any;

  /** Only the fields that have a value. */
  get rows(): MetaRow[] {
    if (!this.aircraft) return [];
    return FIELDS
      .map(([key, label]) => ({ label, value: this.aircraft[key] }))
      .filter(r => r.value !== null && r.value !== undefined && r.value !== '')
      .map(r => ({ label: r.label, value: String(r.value) }));
  }
}
