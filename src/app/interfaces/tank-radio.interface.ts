// Types for the Tank Radio Socket.IO feed (namespace /demo-portal/tank-radio).
// These match the backend contract exactly — keep them in sync with beaver-dam-demo-app-hub-api.

export type Channel = 'intercom' | 'platoon' | 'company' | 'artillery';
export const CHANNELS: Channel[] = ['intercom', 'platoon', 'company', 'artillery'];

export type Priority = 'routine' | 'priority' | 'urgent';

export interface RadioMessage {
  id: number;                 // increases by 1 for each message
  timestamp: string;          // ISO 8601 UTC
  scenario: { id: string; title: string; }; // 'hill-312' | 'tiger-at-the-crossroads'
  channel: Channel;
  from: { callsign: string; role: string; }; // e.g. { callsign: 'Badger 2', role: 'Tank commander' }
  to: string;                 // e.g. 'Badger 1', 'All Cobra', 'Hammer 6'
  priority: Priority;
  text: string;
  requiresAck: boolean;       // true: the user can acknowledge it
  acknowledged: boolean;      // true once anyone has acknowledged it
  source: 'script' | 'listener'; // 'listener' = HQ reply caused by an acknowledgement
  replyTo?: number;           // set on 'listener' messages: id of the acknowledged message
}

export type JoinResult =
  | { ok: true; channels: Channel[]; }
  | { ok: false; error: string; };

export type AckResult =
  | { ok: true; }
  | { ok: false; error: 'not_found' | 'not_required' | 'already_acknowledged' | 'invalid_message_id'; };

// ---- Frontend-only helpers ----

export type RadioConnectionStatus = 'connecting' | 'connected' | 'reconnecting';

/** Outcome of an acknowledge attempt, simplified for the UI. */
export type AckOutcome = 'acknowledged' | 'not_found' | 'failed';

export const CHANNEL_INFO: Record<Channel, { label: string; description: string; }> = {
  intercom: { label: 'Intercom', description: 'Inside one tank, between its crew (commander, gunner, driver, loader)' },
  platoon: { label: 'Platoon', description: 'Between the tanks of the platoon' },
  company: { label: 'Company', description: 'Platoon to company HQ (Hammer 6) and the infantry' },
  artillery: { label: 'Artillery', description: 'Fire missions with the guns (callsign Thunder)' },
};
